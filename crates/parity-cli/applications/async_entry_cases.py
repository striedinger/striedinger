from copy import deepcopy
import hashlib
import json
import subprocess

from jsonschema import ValidationError

from component_render_cases import native
from linked_render_cases import snapshot
from loading_evidence import digest
from pr_gate import gate, git, verify_results


def dormant(side):
    tag = 'role="status"' if side == 0 else 'aria-live="polite"'
    effect = 'async function later(){await 0}' if side == 0 else 'function later(){}'
    return {
        'apps/web/lib.ts': 'export const label="π";export const load=async x=>await x;'
                           'export async function stream(xs){for await(const x of xs){await x}}',
        'apps/web/card.tsx': 'import {label,load} from "./lib.js";'
                             'export function Card(){const handle=async()=>{await load(label)};'
                             'return <p ' + tag + ' onClick={handle}>{label}</p>}',
        'apps/web/message.tsx': 'import {label} from "./lib.js";' + effect +
                                'export function Message(){return <span onClick={later}>{label+"' + str(side) +
                                '"}</span>}',
        'apps/web/nested.tsx': 'import {label} from "./lib.js";'
                               'const outer=async()=>await (async()=>await 0)();'
                               'class C { async f(){await 0} }'
                               'export function Nested(){return <p>{label+"' + str(side) + '"}</p>}',
    }


def rejected(side):
    dep = 'import {start} from "./lib.js";'
    body = 'export function View(){return <p>{"' + str(side) + '"}</p>}'
    forever = 'await new Promise(()=>{})'
    entries = {
        'initialization': 'void start();',
        'arrow': 'void (async()=>'+forever+')();',
        'method': 'class X {static async f(){'+forever+'}} X.f();',
        'caught': 'async function f(){try{'+forever+'}catch{}} f();',
        'dead': 'if(false)await 0;',
        'heritage': 'class C extends (await start()){}',
        'computed': 'const c={async [await start()](){await start()}};',
        'for': 'for await(const elem of []){}',
        'default': 'const f=async(x=start())=>await x;',
        'pattern': 'async function f({key}){await key}',
        'shadow': 'const f=async(__parityAsyncEntry)=>await 0;',
        'early': 'async function f(){return 0;await 1} f();',
        'pending': 'void Promise.resolve().then(start);',
    }
    files = {f'apps/web/{key}.tsx': dep + text + body for key, text in entries.items()}
    files['apps/web/in-render.tsx'] = dep + body.replace('return', 'start();return')
    files['apps/web/lib.ts'] = 'export async function start(){' + forever + '}'
    return files


def check_guards(folder, report):
    for i in range(2):
        root = folder / f"native-inputs-{i}" / "out"
        for row in report["changes"]:
            for path, info in row["replay"]["graphs"][i]["async_guards"].items():
                data = (root / path).read_bytes()
                edits = []
                if len(data) != info["bytes"] or hashlib.sha256(data).hexdigest() != info["sha256"]:
                    raise ValueError("Async entry source mismatch")
                for entry in info["entries"]:
                    lo, hi = entry["body"]
                    if any(not data[k:].startswith((b"await ", b"for await")) for k in entry["sites"]):
                        raise ValueError("Wrong suspension site")
                    if entry["expression"]:
                        edits.extend([(lo, b"(__parityAsyncEntry(),"), (hi, b")")])
                    elif data[lo:lo + 1] == b"{" and data[hi - 1:hi] == b"}":
                        edits.append((lo + 1, b"__parityAsyncEntry();"))
                    else:
                        raise ValueError("Wrong block position")
                for k, text in sorted(edits, reverse=True):
                    data = data[:k] + text + data[k:]
                data += b"\n;import {deny as __parityAsyncEntry} from 'parity:renderer';"
                if hashlib.sha256(data).hexdigest() != info["audited_sha256"]:
                    raise ValueError("Async entry transformation mismatch")


def v8_boundaries():
    cases = {
        'await 0': True,
        'async function f(){await 0}': False,
        'void (async()=>await 0)()': False,
        'class C extends (await x) {}': True,
        'class C { [await k] = 1 }': True,
        'class C{static [await k](){}}': True,
        'const o={async [await k](){await q}}': True,
        'class C{async f(){await 0}}': False,
        'async function f(){class C{[await k](){}}}': False,
        'const o={async await(){await 0}}': False,
        'if(false)await 0': True,
        'for await(const x of []){}': True,
        'async function f(){for await(const x of []){}}': False,
        'await using x=null': True,
        'async function f(){await using x=null}': False,
        'import {await as x} from "dep"': False,
        'export default async()=>await import("m")': False,
        'export default (await import("m"))': True,
    }
    script = """
const {SourceTextModule}=require('node:vm');
const cases=JSON.parse(process.argv[1]);
for(const [text,expected] of Object.entries(cases)){
  const module=new SourceTextModule(text);
  if(module.hasTopLevelAwait()!==expected)throw Error(text);
}
"""
    subprocess.run(["node", "--permission", "--experimental-vm-modules", "--disable-warning=ExperimentalWarning",
                    "-e", script, json.dumps(cases)], check=True, timeout=10)


def mutation_checks(report):
    method = "component_render_replay"
    for field in ("scope", "total", "source", "same", "duplicate", "site", "overlap", "owner",
                  "foreign", "missing", "inconsistent"):
        altered = deepcopy(report)
        receipt = altered[method]
        rows = [r for r in altered["changes"] if r["method"] == method]
        guards = rows[-1]["replay"]["graphs"][0]["async_guards"]
        plan = guards["nested.js"]
        first, second = plan["entries"][:2]
        if field == "scope":
            receipt["linker"]["async_boundary"] = "allow"
        elif field == "total":
            receipt["linker"]["guarded_modules"] += 1
        elif field == "source":
            plan["sha256"] = "0" * 64
        elif field == "same":
            plan["audited_sha256"] = plan["sha256"]
        elif field == "duplicate":
            first["sites"] *= 2
        elif field == "site":
            first["sites"][0] = first["body"][1]
        elif field == "overlap":
            second["body"][1] = first["body"][1] + 1
        elif field == "owner":
            first["sites"] = second["sites"]
        elif field == "foreign":
            guards["other.js"] = guards.pop("nested.js")
        elif field == "missing":
            del guards["nested.js"]
        else:
            guards["lib.js"]["audited_sha256"] = "f" * 64
        receipt["witnesses_sha256"] = digest(rows)
        try:
            verify_results(altered, 1)
        except (ValueError, ValidationError):
            continue
        raise ValueError(f"Accepted modified async plan for {field}")


def check_async_entries(cli, folder):
    v8_boundaries()
    repo = folder / "async-entries"
    repo.mkdir()
    git(repo, "init", "-q")
    commits = [snapshot(repo, dormant(i)) for i in range(2)]
    for i, order in enumerate([commits, commits[::-1]]):
        output = folder / f"async-entries-{i}"
        summary = gate(cli, repo, *order, output)
        report = json.loads((output / "runtime.json").read_bytes())
        if (summary["exit"] != 1 or summary["coverage"]["different"] != 3
                or report["component_render_replay"]["linker"]["guarded_modules"] != 7
                or report["linked_render_replay"]["linker"]["guarded_modules"] != 4):
            raise RuntimeError((summary, report.get("component_render_replay")))
        card, message, nested = [r["replay"] for r in report["changes"]]
        if (message["html"] != [f"<span>π{n}</span>" for n in (i, 1 - i)]
                or nested["html"] != [f"<p>π{n}</p>" for n in (i, 1 - i)]
                or not all(s.endswith(">π</p>") for s in card["html"])):
            raise RuntimeError("Incorrect HTML across monitored provider graphs")
        if not i:
            native(repo.parent / "native-async", report, dormant)
            check_guards(repo.parent / "native-async", report)
            mutation_checks(report)
    a, b = [snapshot(repo, rejected(i)) for i in range(2)]
    p = subprocess.run([cli, "emission", "--runtime", "--against", a, "--candidate", b, "--root", "apps/web"],
                       cwd=repo, capture_output=True, timeout=60)
    report = json.loads(p.stdout)
    verify_results(report, p.returncode)
    if (p.returncode != 2 or any(row["method"] in ("linked_render_replay", "component_render_replay")
                                for row in report["changes"])
            or report["component_render_replay"]["linker"]["failed_batches"]
            or report["component_render_replay"]["linker"]["attempted"] < 6):
        raise RuntimeError((report.get("component_render_replay"), report["coverage"]))
    print("Checked async entry across both graphs, nested bodies, module suspension and 11 evidence mutations")
