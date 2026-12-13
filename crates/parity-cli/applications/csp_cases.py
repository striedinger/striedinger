from copy import deepcopy
import json

from browser_cases import reject
from csp_route import HERE, ROUTE, execute
from csp_traces import compare, parse, plan


def check_csp(folder):
    schedule = plan()
    sequences = schedule["sequences"]
    bound = schedule["complete"]
    if (bound != 584 or len({tuple(s) for s in sequences[:bound]}) != bound
            or sum(map(len, sequences[:bound])) != 1672 or schedule["subscriber"] != 586):
        raise RuntimeError("Missing CSP traces")
    inputs = folder / "csp-handler.js"
    inputs.write_text("""
import { count } from "../../lib/count"
export async function POST(request) {
    const value = count()
    console.warn("step", value)
    return new Response(String(value), {headers: {"test": String(Date.now())}})
}
""")
    counter = folder / "csp-count.js"
    counter.write_text("let n = 0; export function count(){return ++n}")
    sample = dict(schedule, sequences=[["legacy", "expiry"], ["legacy"]], subscriber=1)
    harness = (HERE / "csp.mjs.fixture").read_bytes()
    result = execute(folder / "csp", {ROUTE: inputs, "lib/count.js": counter}, sample, harness)
    (first, second), (fresh,) = result["results"]
    if (first["body"] != "MQ==" or second["body"] != "Mg==" or first["headers"] == second["headers"]
            or first["warnings"] or dict(first, warnings=[["step", 1]]) != fresh
            or first["stderr_base64"] != "c3RlcCAxCg=="):
        raise RuntimeError(result)
    for raw in (b"", b"\x1e\x1e\x1eunexpected", b"\x1e\x1e\x1e\x1e"):
        reject(parse, b"{}", raw, sample)
    rows = [[first for _ in actions] for actions in sequences]
    side = {"node": result["node"], "results": rows}
    other = deepcopy(side)
    reject(compare, sample, [side, other])
    reject(compare, schedule, [side, dict(other, results=rows[:-1])])
    reject(compare, schedule, [side, dict(other, node="unknown")])
    if compare(schedule, [side, other]) != {"status": "BOUNDED_EQUIVALENT"}:
        raise RuntimeError("Unexpected change")
    for replacement in (second, fresh, dict(first, status=400), dict(first, stderr_base64="")):
        other["results"][bound - 1][2] = replacement
        witness = compare(schedule, [side, other])
        if (witness["status"] != "NOT_EQUIVALENT" or witness["subscriber"]
                or witness["step"] != 2 or witness["sequence_index"] != bound - 1):
            raise RuntimeError(json.dumps(witness))
    print("Checked CSP finite trace completeness, fresh module state, clock, stderr framing and effect differences")
