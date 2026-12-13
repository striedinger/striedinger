import base64
import itertools
import json


ACTIONS = ("legacy", "duplicate", "batch", "malformed", "ignored", "declared", "limit", "over")
DEPTH = 3
IP = "203.0.113.7"


def plan():
    requests = {}

    def request(name, body, *, address=IP, advance=0, **headers):
        fields = {"content-type": "application/csp-report", "x-forwarded-for": address, **headers}
        requests[name] = {"body": body, "headers": fields, "advance": advance}

    def legacy(query):
        return json.dumps({"csp-report": {"blocked-uri": "https://cdn.example/file?" + query,
                                         "effective-directive": "script-src", "line-number": 12}})

    def batch(keys):
        return json.dumps([{"type": "csp-violation", "body": {"blockedURL": "inline",
                           "effectiveDirective": str(k)}} for k in keys])

    modern = {"content-type": "application/reports+json"}
    request("legacy", legacy("first"))
    request("duplicate", legacy("second"), address="[::ffff:203.0.113.7]")
    request("batch", batch(["image", "script", "image"]), **modern)
    request("malformed", "{")
    request("ignored", "{}")
    request("declared", legacy("long"), **{"content-length": "65537"})
    request("limit", legacy("fit").ljust(65536))
    request("over", legacy("over").ljust(65537))
    request("before", batch(["early"]), advance=59999, address="[::ffff:203.0.113.7]", **modern)
    request("expiry", batch(["early"]), advance=1, **modern)
    request("other", batch(["other"]), address="203.0.113.8", **modern)
    request("overflow", batch(range(500, 521)), **modern)
    fill = []
    for i in range(25):
        name = "fill" + str(i)
        request(name, batch(range(i * 20, i * 20 + 20)), **modern)
        fill.append(name)

    sequences = [list(seq) for n in range(1, DEPTH + 1) for seq in itertools.product(ACTIONS, repeat=n)]
    complete = len(sequences)
    sequences.extend([["ignored"] * 30 + ["before", "other", "expiry"], [*fill, "overflow", "fill0"]])
    sequences.append(["legacy"])
    return {"requests": requests, "sequences": sequences, "complete": complete, "subscriber": len(sequences) - 1}


def parse(stdout, stderr, schedule):
    result = json.loads(stdout)
    logs = stderr.split(b"\x1e")
    count = sum(map(len, schedule["sequences"]))
    if len(logs) != count + 1 or logs[-1]:
        raise ValueError("Unframed stderr or incomplete POST replay")
    stream = iter(logs)
    for sequence, steps in zip(schedule["sequences"], result["results"], strict=True):
        for _, step in zip(sequence, steps, strict=True):
            if set(step) != {"status", "headers", "body", "warnings"} or not isinstance(step["warnings"], list):
                raise ValueError("Malformed response")
            step["stderr_base64"] = base64.b64encode(next(stream)).decode()
    return result


def compare(schedule, sides):
    left, right = sides
    if left["node"] != right["node"] or schedule != plan():
        raise ValueError("Expected a complete replay under one Node version")
    pairs = list(zip(schedule["sequences"], left["results"], right["results"], strict=True))
    for index, (actions, first, second) in enumerate(pairs):
        for offset, (_, a, b) in enumerate(zip(actions, first, second, strict=True)):
            if a != b:
                return {"status": "NOT_EQUIVALENT", "sequence_index": index, "step": offset,
                        "actions": actions[:offset + 1], "subscriber": index == schedule["subscriber"],
                        "original": a, "candidate": b}
    return {"status": "BOUNDED_EQUIVALENT"}


def check_reference(schedule, side):
    for actions, steps in zip(schedule["sequences"], side["results"], strict=True):
        seen = set()
        for action, step in zip(actions, steps, strict=True):
            status = {"declared": 413, "over": 413, "malformed": 400}.get(action, 204)
            if (step["status"], step["headers"], step["body"]) != (status, [], ""):
                raise ValueError("Unexpected HTTP response to " + action)
            if action.startswith("fill"):
                first = 20 * int(action[4:])
                keys = list(map(str, range(first, first + 20)))
            elif action == "overflow":
                keys = list(map(str, range(500, 520)))
            elif action == "batch":
                keys = ["image", "script"]
            elif action in ("legacy", "duplicate", "limit"):
                keys = ["script-src"]
            else:
                keys = {"expiry": ["early"], "other": ["other"]}.get(action, [])
            expected = []
            for key in keys:
                if key in seen:
                    continue
                if len(seen) == 500:
                    seen.clear()
                seen.add(key)
                expected.append(key)
            raw = base64.b64decode(step["stderr_base64"], validate=True)
            if [json.loads(line)["directive"] for line in raw.splitlines()] != expected:
                raise ValueError("Unexpected logging transitions for " + action)
