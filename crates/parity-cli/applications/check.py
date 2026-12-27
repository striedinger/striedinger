import argparse
import hashlib
import json
from pathlib import Path
import shutil
from statistics import median
import subprocess
import tempfile

from jsonschema import Draft202012Validator
from referencing import Registry, Resource
from batch_gate_cases import check_batch
from state_corpus import check_web_states
from pr_gate_cases import check_commits
from promise_cases import check_promises
from async_export_cases import check_exports
from async_completion_cases import check_async_exits
from reaction_cases import check_reactions
from browser_cases import check_browser
from home_cases import check_home
from home_host_cases import check_home_hosts
from csp_cases import check_csp
from host_cases import check_host_changes, check_host_proofs, check_host_returns
from static_render_cases import check_static_renders
from async_entry_cases import check_async_entries
from component_render_cases import check_component_inputs
from linked_callback_cases import check_linked_callbacks
from linked_exec_cases import check_linked_exec
from linked_render_cases import check_linked_renders
from role_cases import check_role_queries
from subtree_cases import check_subtree_queries
from list_cases import check_list_queries
from visit_cases import check_list_visits
from web_gate import check_emitted_conditions
from join_cases import check_joins
from array_callback_cases import check_array_callbacks
from forward_cases import check_array_forward
from layout_cases import check_layout
from repair_cases import check_repair
from dispatch_cases import check_dispatch
from regexp_exec_cases import check_regexp_exec
from capture_cases import check_captures
from property_cases import check_properties
from closed_binding_cases import check_closed_bindings
from record_flow import check_record_flow
from record_projections import check_projections
from nullable_state import check_nullable
from guarded_cases import check_guarded_calls
from esm_cases import check_esm_links
from loading_cases import check_loading
from initialization_cases import check_initialization
from package_cases import check_package_entries
from package_resolution_cases import check_package_resolution
from discard_cases import check_discarded_returns
from linked_returns import check_linked_returns
from registration_cases import check_registrations
from script_cases import check_scripts
from loader_cases import check_loaders
from application_graph_cases import check_application_graph
from prop_link_cases import check_prop_links
from route_cases import check_routes
from control_cases import check_controls
from interaction_cases import check_interactions
from query_cases import check_query_projections
from mapped_cases import check_mapped_returns
from array_composition_cases import check_array_composition
from unicode_runs import check_unicode_runs
from batch_cases import check_batches
from batch_effect_cases import check_batch_effects
from data_props_cases import check_data_props
from next_manifest import audit as audit_next
from producer_cases import check_linked_keys, check_producers, check_render_paths
from range_cases import check_range_writes
from choice_cases import check_choices
from choice_gate_cases import check_choice_proofs
from rotation_cases import check_rotation
from scale_cases import check_products, check_rounding
from panel_cases import check_panels
from resolution import audit
from string_cases import check_stored_patterns, check_string_calls
from consumer_cases import check_consumers
from prop_cases import check_props


here = Path(__file__).resolve().parent
root = here.parents[2]
modules = json.loads((here / "modules.json").read_text())
schema = Draft202012Validator(json.loads((here.parent / "result.schema.json").read_text()))


def compile_modules(folder):
    project = folder / "tsconfig.json"
    options = {"target": "ESNext", "module": "ESNext", "noCheck": True, "noResolve": True,
               "types": [], "rootDir": str(root), "outDir": str(folder)}
    project.write_text(json.dumps({"compilerOptions": options, "files": [str(root / p) for p in modules]}))
    subprocess.run(["pnpm", "exec", "tsc", "--project", project], cwd=root, check=True, timeout=60)


def compare(cli, path, candidate, name, case):
    args = [cli, "compare", path, candidate, "--function", name]
    records = name in {"getEpisodeDurationSeconds", "selectLimit"}
    if records:
        args.append("--assume-immutable-records")
    elif name != "bmiCategory":
        args.append("--assume-numeric-intrinsics")
    process = subprocess.run(args, cwd=root, capture_output=True, timeout=20)
    report = json.loads(process.stdout)
    schema.validate(report)
    expected = (1, "NOT_EQUIVALENT") if case == "regressions" else (0, "SOLVER_VERIFIED")
    if (process.returncode, report["status"]) != expected:
        raise RuntimeError(report)
    if report["function"] != name or report["domain_source"] != "default" or not report["input_domain"]:
        raise RuntimeError(report)
    for file, declaration in zip([path, candidate], report["declarations"], strict=True):
        data = (root / file).read_bytes()
        selected = data[declaration["start_byte"]:declaration["end_byte"]]
        if declaration["sha256"] != hashlib.sha256(data).hexdigest() or not selected.startswith(f"function {name}(".encode()):
            raise RuntimeError(report)
    if records:
        if report["semantic_model"] != "immutable-records-v1" or not report["record_layout"]["slots"]:
            raise RuntimeError(report)
        if case == "rewrites" and not report["declarations"][1]["helpers"]:
            raise RuntimeError(report)
        if schema.is_valid(dict(report, semantic_model="primitive-js-v2")):
            raise RuntimeError("record results must retain their input contract")
    if case == "emitted" and not report["structural_identity"]:
        raise RuntimeError(report)
    if case == "regressions":
        check_witness(name, report["counterexamples"][0])
    return report


def check_witness(name, witness):
    if name == "getEpisodeDurationSeconds":
        saved = witness["inputs"][1]["fields"]["durationSeconds"]
        if saved != {"kind": "number", "payload": "0000000000000000"}:
            raise RuntimeError(witness)
    if name == "bmiCategory":
        if (witness["inputs"][0]["payload"], witness["original"]["payload"], witness["candidate"]["payload"]) != ("4039000000000000", "overweight", "healthy"):
            raise RuntimeError(witness)
    if name == "getApcaLevel" and witness["inputs"][0]["payload"] not in ("4056800000000000", "c056800000000000"):
        raise RuntimeError(witness)
    if name in {"getApcaLevel", "bmiCategory"} and witness["origin"] != "solver-model":
        raise RuntimeError(witness)
    if name == "readNumber" and (witness["original"]["payload"], witness["candidate"]["payload"]) != ("8000000000000000", "0000000000000000"):
        raise RuntimeError(witness)


def module_schema():
    result = json.loads((here.parent / "result.schema.json").read_text())
    registry = Registry().with_resource(result["$id"], Resource.from_contents(result))
    contract = json.loads((here.parent / "module.schema.json").read_text())
    Draft202012Validator.check_schema(contract)
    registry = registry.with_resource(contract["$id"], Resource.from_contents(contract))
    build = json.loads((here.parent / "build.schema.json").read_text())
    Draft202012Validator.check_schema(build)
    jsx = json.loads((here.parent / "jsx.schema.json").read_text())
    Draft202012Validator.check_schema(jsx)
    registry = registry.with_resource(jsx["$id"], Resource.from_contents(jsx))
    app = json.loads((here.parent / "application.schema.json").read_text())
    Draft202012Validator.check_schema(app)
    return tuple(Draft202012Validator(schema, registry=registry) for schema in (contract, build, app))


def check_application(cli, folder, percentage, validator):
    source = folder / "checkout"
    source.mkdir()
    for name in ("checkout", "pricing"):
        (source / f"{name}.ts").write_bytes((here / f"{name}.ts.fixture").read_bytes())
    (source / "percentage.ts").write_bytes((root / percentage).read_bytes())
    project = folder / "checkout.json"
    project.write_text(json.dumps({
        "compilerOptions": {"target": "ESNext", "module": "ESNext", "strict": True, "types": [],
                            "outDir": "compiled", "rootDir": "checkout"},
        "include": ["checkout/*.ts"],
    }))
    subprocess.run(["pnpm", "exec", "tsc", "--project", project], cwd=root, check=True, timeout=60)
    compiled = folder / "compiled"
    rewrite = folder / "rewritten"
    regression = folder / "broken"
    shutil.copytree(compiled, rewrite)
    (rewrite / "pricing.js").write_bytes((here / "pricing-rewrite.js.fixture").read_bytes())
    shutil.copytree(compiled, regression)
    library = regression / "percentage.js"
    library.write_text(library.read_text().replace("/ 100", "/ 10", 1).replace('direction === "increase"', 'direction !== "increase"'))
    for candidate in (compiled, rewrite, regression):
        run = subprocess.run([cli, "app", source, candidate, "--assume-numeric-intrinsics"],
                             cwd=root, capture_output=True, timeout=60)
        report = json.loads(run.stdout)
        validator.validate(report)
        broken = candidate == regression
        expected = "NOT_EQUIVALENT" if broken else "SOLVER_VERIFIED"
        if report["status"] != expected or run.returncode != int(broken):
            raise RuntimeError(report)
        if report["observation_coverage"]["unresolved"] or report["observation_coverage"]["isolated"]:
            raise RuntimeError(report["observation_coverage"])
        if report["coverage"] != dict(total=3, verified=0 if broken else 3,
                                      different=3 if broken else 0, unresolved=0, observations=11):
            raise RuntimeError(report["coverage"])
        files = {f["path"]: f for f in report["files"]}
        if set(files) != {"checkout.js", "pricing.js", "percentage.js"}:
            raise RuntimeError("application path mismatch")
        if any(not all(f["imports"]) for name, f in files.items() if name != "percentage.js"):
            raise RuntimeError("missing dependency evidence")
        entries = {e["name"]: e for f in files.values() for e in f["module"]["entries"]}
        if len(entries) != 9:
            raise RuntimeError("missing public operation")
        for name in ("applyPercent", "reversePercent"):
            observation = entries[name]["observations"][0]
            if observation["string_predicates"] != {"2": "increase"}:
                raise RuntimeError("lost percentage direction predicate")
            if broken:
                example = [{"kind": "number", "payload": "4024000000000000"}] * 2
                example.append({"kind": "string", "payload": "increase"})
                if observation["counterexamples"][0]["inputs"] != example:
                    raise RuntimeError("expected replay on ordinary numeric inputs and a matching direction")
        if broken:
            if entries["quote"]["observations"][0]["status"] != "NOT_EQUIVALENT":
                raise RuntimeError("indirect regression was missed")
            if validator.is_valid(dict(report, status="SOLVER_VERIFIED")):
                raise RuntimeError("incorrect application accepted")
        (folder / f"application-{candidate.name}.json").write_bytes(run.stdout)
        print(f'checkout {candidate.name:10} {expected:16} {report["duration_ms"]:8.2f} ms')


def check_project(cli, folder, validator):
    source = folder / "project"
    source.mkdir()
    config = {"compilerOptions": {"module": "ESNext", "moduleResolution": "bundler",
                                   "paths": {"@/*": ["./*"]}, "strict": True, "types": []}}
    (source / "tsconfig.json").write_text(json.dumps(config))
    (source / "limits.ts").write_text("const minute = 60 * 1000; export const windowMs = 5 * minute;")
    (source / "policy.ts").write_text("import {windowMs} from '@/limits'; export const expired=(elapsed:number)=>elapsed>=windowMs;")
    (source / "screen.ts").write_text("import {expired} from './policy'; export const showLogin=(age:number)=>expired(age);")
    for value in (300000, 300001):
        candidate = folder / f"project-{value}"
        shutil.copytree(source, candidate)
        (candidate / "limits.ts").write_text(f"export const windowMs = {value};")
        run = subprocess.run([cli, "project", source, candidate], cwd=root, capture_output=True, timeout=60)
        report = json.loads(run.stdout)
        validator.validate(report)
        changed = value != 300000
        expected = "NOT_EQUIVALENT" if changed else "SOLVER_VERIFIED"
        if report["status"] != expected or run.returncode != int(changed):
            raise RuntimeError(report)
        if report["changed_files"] != 1 or report["coverage"]["different" if changed else "verified"] != 3:
            raise RuntimeError("missed constant or caller")
        if report["project"]["affected"] != ["limits.js", "policy.js", "screen.js"]:
            raise RuntimeError("incomplete affected graph")
        if changed:
            witness = report["files"][2]["module"]["entries"][0]["observations"][0]["counterexamples"][0]
            if witness["original"]["payload"] is not True or witness["candidate"]["payload"] is not False:
                raise RuntimeError(witness)
            result = audit(report, candidate)
            if result["matched"] != 2:
                raise RuntimeError(result)
            (folder / "resolution.json").write_text(json.dumps(result, indent=2))
        (folder / f"project-{value}.json").write_bytes(run.stdout)
        print(f'project {value} {expected} {report["duration_ms"]:.2f} ms')


def check_clock(cli, folder, validator):
    source = folder / "clock"
    source.mkdir()
    (source / "tsconfig.json").write_text(json.dumps({"compilerOptions": {"moduleResolution": "bundler"}}))
    original = (root / "apps/web/app/[locale]/tools/_tools/utilities/world-clock/zone-converter.tsx").read_text()
    condition = "hour >= 9 && hour < 18"
    if original.count(condition) != 1:
        raise ValueError("Expected one working-hour predicate")
    (source / "clock.tsx").write_text(original)
    for case, predicate in [("rewrite", "9 <= hour && 18 > hour"), ("regression", "hour >= 9 && hour <= 18")]:
        candidate = folder / f"clock-{case}"
        shutil.copytree(source, candidate)
        (candidate / "clock.tsx").write_text(original.replace(condition, predicate))
        run = subprocess.run([cli, "project", source, candidate], cwd=root, capture_output=True, timeout=60)
        report = json.loads(run.stdout)
        validator.validate(report)
        if run.returncode != 2 or report["status"] != "UNSUPPORTED" or report["coverage"]["observations"]:
            raise RuntimeError("UI components must not receive module credit")
        entries = {entry["name"]: entry for entry in report["files"][0]["locals"]["entries"]}
        changed = case == "regression"
        check = entries["isWorkingHour"]["observations"][0]
        expected = "NOT_EQUIVALENT" if changed else "SOLVER_VERIFIED"
        if check["status"] != expected or entries["ZoneConverter"]["status"] != "UNSUPPORTED":
            raise RuntimeError(entries)
        difference = {"path": "clock.js", "name": "isWorkingHour", "scope": "locals"}
        if report["project"]["differences"] != ([difference] if changed else []):
            raise RuntimeError("incorrect isolated difference index")
        if changed:
            witness = check["counterexamples"][0]
            if (witness["inputs"] != [{"kind": "number", "payload": "4032000000000000"}]
                    or witness["original"]["payload"] is not False or witness["candidate"]["payload"] is not True):
                raise RuntimeError(witness)
        (folder / f"clock-{case}.json").write_bytes(run.stdout)
        print(f'clock {case} {expected} {report["duration_ms"]:.2f} ms')


def check_next(cli, folder, validator):
    with tempfile.TemporaryDirectory(dir=folder) as tmp:
        project = Path(tmp)
        app = project / "app"
        app.mkdir()
        (project / "tsconfig.json").write_text(json.dumps({"compilerOptions": {"moduleResolution": "bundler"}}))
        (app / "page.tsx").write_text("import {read} from './data'; export default function Page(){return <p>{read(1)}</p>}")
        (app / "data.ts").write_text("export function read(x:number){return x+1}")
        (app / "view.tsx").write_text("export function View({name}: Props){return <b>{name}</b>}")
        (app / "robots.ts").write_text("export default function robots(){return {ok:true}}")
        (app / "icon.svg").write_text("<svg/>")
        run = subprocess.run([cli, "project", project, project], cwd=root, capture_output=True, timeout=60)
        report = json.loads(run.stdout)
        validator.validate(report)
        if run.returncode != 2 or report["status"] != "UNSUPPORTED":
            raise RuntimeError("Expected partial application coverage")
        if report["project"]["jsx"]["verified"] != 1:
            raise RuntimeError("Expected one isolated JSX descriptor")
        types = project / ".next/types"
        server = project / ".next/server"
        types.mkdir(parents=True)
        server.mkdir()
        (types / "validator.ts").write_text('type Page = typeof import("../../app/page.js")')
        manifest = server / "app-paths-manifest.json"
        entries = {"/page": "app/page.js", "/robots.txt/route": "app/robots.txt/route.js",
                   "/icon.svg/route": "app/icon.svg/route.js", "/_not-found/page": "app/_not-found/page.js"}
        manifest.write_text(json.dumps(entries))
        result = audit_next(report, project)
        route = result["routes"]["/page"]
        if (result["counts"] != {"direct": 1, "metadata_convention": 1, "asset_convention": 1, "unmatched": 1}
                or route["file_status"] != "UNSUPPORTED" or route["static_imports"]["verified_modules"] != ["app/data.js"]
                or result["missing_from_typegen"] or result["missing_from_graph"] or result["missing_from_manifest"]):
            raise RuntimeError(result)
        manifest.write_text('{"/page":"app/page.js","/page":"app/else.js"}')
        try:
            audit_next(report, project)
        except ValueError as error:
            if "Duplicate JSON key" not in str(error):
                raise
        else:
            raise RuntimeError("Duplicate manifest entry accepted")
        manifest.write_text(json.dumps(entries))
        (app / "data.ts").write_text("export const read = x => 0")
        try:
            audit_next(report, project)
        except ValueError as error:
            if "changed candidate" not in str(error):
                raise
        else:
            raise RuntimeError("Stale candidate accepted")
        (app / "robots.txt").mkdir()
        (app / "robots.txt/route.ts").write_text("export function GET(){return 0}")
        fresh = subprocess.run([cli, "project", project, project], cwd=root, capture_output=True, timeout=60)
        ambiguous = audit_next(json.loads(fresh.stdout), project)
        if ambiguous["routes"]["/robots.txt/route"]["mapping"] != "ambiguous":
            raise RuntimeError("Conflicting metadata route resolved silently")
        print("Next inventory checked direct, metadata, asset, generated, duplicate, ambiguous and stale inputs")


def check_jsx(cli, folder):
    view = folder / "view"
    view.mkdir()
    source = view / "original.tsx"
    candidate = view / "candidate.tsx"
    text = """function Banner({label, x}: Props) {
        return <div hidden={!x} title={label}>
            <span>{x === "ok" ? "yes" : label}</span>
            {x && <b>{x}</b>}
        </div>;
    }"""
    source.write_text(text)
    candidate.write_text(text.replace("!x", "!!!x").replace('x === "ok" ? "yes" : label', 'x !== "ok" ? label : "yes"'))
    contract = json.loads((here.parent / "jsx.schema.json").read_text())
    validator = Draft202012Validator(contract)
    result = subprocess.run([cli, "jsx", source, candidate], check=True, capture_output=True, timeout=30)
    report = json.loads(result.stdout)
    validator.validate(report)
    if report["status"] != "SOLVER_VERIFIED":
        raise RuntimeError(report)
    declarations = report["entries"][0]["ir"]["declarations"]
    config = view / "tsconfig.json"
    config.write_text(json.dumps({"compilerOptions": {"jsx": "react", "jsxFactory": "h", "target": "ESNext",
                                 "module": "ESNext", "noResolve": True, "noCheck": True, "types": []},
                                 "files": ["original.tsx"]}))
    subprocess.run(["pnpm", "exec", "tsc", "--project", config], cwd=root, check=True, timeout=60)
    reference = """
function encode(value) {
  if (value === null) return {kind:"null"};
  if (value === undefined) return {kind:"undefined"};
  if (typeof value === "object") return value;
  if (typeof value === "number") {
    const bytes = new DataView(new ArrayBuffer(8));
    bytes.setFloat64(0, value);
    return {kind:"number",payload:bytes.getBigUint64(0).toString(16).padStart(16,"0")};
  }
  return {kind:typeof value, payload:value};
}
function h(host, attributes, ...children) {
  return {tag:{host},attributes:Object.entries(attributes ?? {}).map(([k,v])=>[k,encode(v)]),children:children.map(encode)};
}
const inputs = [null, undefined, false, true, 0, -0, NaN, Infinity, -1, 1, "", "ok", "🦀"];
console.log(JSON.stringify(inputs.map(x=>[encode(x),Banner({label:"name",x})])));
"""
    emitted = (view / "original.js").read_text()
    cases = subprocess.run(["timeout", "3", "node", "--permission", "--max-old-space-size=64", "--input-type=module", "-"],
                           input=(emitted + reference).encode(), capture_output=True, check=True, timeout=5)
    replay = (here.parent / "src/jsx-replay.js.fixture").read_text()
    for value, expected in json.loads(cases.stdout):
        data = {"props": {"label": {"kind": "string", "payload": "name"}, "x": value}, "trees": declarations}
        actual = subprocess.run(["timeout", "3", "node", "--permission", "--max-old-space-size=64", "-e", replay],
                                input=json.dumps(data).encode(), check=True, capture_output=True, timeout=5)
        if json.loads(actual.stdout) != [False, [expected, expected]]:
            raise RuntimeError((value, expected, actual.stdout))
    candidate.write_text(text.replace('x === "ok"', 'x === "changed"'))
    run = subprocess.run([cli, "jsx", source, candidate], capture_output=True, timeout=30)
    regression = json.loads(run.stdout)
    validator.validate(regression)
    if run.returncode != 1 or regression["status"] != "NOT_EQUIVALENT":
        raise RuntimeError(regression)
    regression["entries"][0]["counterexamples"] = []
    if validator.is_valid(regression):
        raise RuntimeError("Accepted a difference with no witness")
    print("JSX descriptor rewrite, mutation and 13 TypeScript emitter inputs checked")


def check_hooks(cli, folder):
    view = folder / "hooks"
    view.mkdir()
    original = """import {useState, useMemo} from "react";
    function Panel({title}) {
      const [open, setOpen] = useState(false);
      const [seen, setSeen] = useState(() => false);
      const label = title ?? "empty";
      const text = useMemo(() => seen ? label : "hidden", [seen, label]);
      const toggle = () => {setOpen(!open); setOpen(!open); setSeen(open)};
      return <>
        <button onClick={toggle}>{text}</button>
        <button onClick={() => {setOpen(false); setSeen(false)}}>reset</button>
      </>;
    }"""
    rewrite = original.replace("setOpen(!open); setOpen(!open)", "setOpen(v => !v)").replace(
        'useMemo(() => seen ? label : "hidden", [seen, label])', 'seen ? label : "hidden"')
    mutant = rewrite.replace("setSeen(open)", "setSeen(false)")
    sources = [view / f"{name}.tsx" for name in ("original", "rewrite", "mutant")]
    for source, text in zip(sources, (original, rewrite, mutant), strict=True):
        source.write_text(text)
    validator = Draft202012Validator(json.loads((here.parent / "jsx.schema.json").read_text()))
    replay = (here.parent / "src/jsx-replay.js.fixture").read_text()
    results = []
    for source, code in zip(sources[1:], (0, 1), strict=True):
        process = subprocess.run([cli, "jsx", sources[0], source], capture_output=True, timeout=20)
        report = json.loads(process.stdout)
        validator.validate(report)
        if process.returncode != code:
            raise RuntimeError(report)
        results.append(report["entries"][0])
        (view / source.with_suffix(".json").name).write_bytes(process.stdout)
    if results[0]["ir"]["reachable_pairs"] != 3:
        raise RuntimeError("Expected three reachable pairs")
    witness = results[1]["counterexamples"][0]
    if witness["clicks"][:2] != [0, 0]:
        raise RuntimeError(witness)
    config = view / "tsconfig.json"
    config.write_text(json.dumps({"compilerOptions": {"jsx": "react-jsx", "target": "ESNext",
        "module": "CommonJS", "noResolve": True, "noCheck": True, "types": []},
        "files": [source.name for source in sources]}))
    subprocess.run(["pnpm", "exec", "tsc", "--project", config], cwd=root, check=True, timeout=60)
    driver = """
const peers = require("node:module").createRequire(require.resolve("@testing-library/react"));
const {JSDOM} = require("jsdom");
const dom = new JSDOM("<main></main>");
global.window = dom.window;
global.document = window.document;
global.IS_REACT_ACT_ENVIRONMENT = true;
const React = peers("react");
const {createRoot} = peers("react-dom/client");
const container = document.querySelector("main");
const root = createRoot(container);
function run(Component) {
  const clicks = [];
  const output = [];
  for (const [index,title] of [[null,"one"],[0,"one"],[0,"one"],[0,"two"],[1,null],[0,null],[0,null],[1,""]]) {
    React.act(() => root.render(React.createElement(React.StrictMode, null, React.createElement(Component,{title}))));
    if (index !== null) {
      React.act(() => container.children[index].click());
      clicks.push(index);
    }
    output.push({title, clicks:[...clicks], text:container.firstChild.textContent});
  }
  return output;
}
"""
    outputs = []
    for source in sources:
        emitted = source.with_suffix(".js").read_text()
        script = driver + "(function(require,exports) {\n" + emitted + "\nconsole.log(JSON.stringify(run(Panel)));\n})(peers,{});"
        output = subprocess.run(["node", "-"], input=script.encode(), cwd=root, capture_output=True, timeout=15)
        if output.returncode or output.stderr:
            raise RuntimeError(output.stderr)
        outputs.append(json.loads(output.stdout))
    for step, item in enumerate(outputs[0]):
        title = item["title"]
        prop = {"kind": "null"} if title is None else {"kind": "string", "payload": title}
        for i, entry in enumerate(results, 1):
            data = {"trees": entry["ir"]["declarations"], "props": {"title": prop}, "clicks": item["clicks"]}
            actual = subprocess.run(["node", "--permission", "-e", replay], input=json.dumps(data).encode(),
                                    check=True, capture_output=True, timeout=5)
            labels = [tree["children"][0]["children"][0]["payload"] for tree in json.loads(actual.stdout)[1]]
            if labels != [item["text"], outputs[i][step]["text"]]:
                raise RuntimeError((step, i, labels, outputs))
    print("Checked three React StrictMode components across eight renders with batched clicks, prop changes and reset")
    check_instances(cli, view, original, rewrite, driver, replay)


def check_instances(cli, folder, original, rewrite, driver, replay):
    projects = [folder / "before", folder / "after"]
    page = """import {Panel} from "./panel";
export default function Page() {
  return <div><Panel title="left"/><Panel title="right"/></div>;
}"""
    for project, source in zip(projects, (original, rewrite), strict=True):
        project.mkdir()
        (project / "tsconfig.json").write_text('{"compilerOptions":{"moduleResolution":"bundler","jsx":"react-jsx"}}')
        (project / "panel.tsx").write_text(source.replace("function Panel", "export function Panel"))
        (project / "page.tsx").write_text(page)
    result = subprocess.run([cli, "project", *projects], check=True, capture_output=True, timeout=30)
    report = json.loads(result.stdout)
    if report["coverage"]["verified"] != 2:
        raise RuntimeError(report["coverage"])
    entry = report["files"][0]["linked_jsx"]["entries"][0]
    if entry["ir"]["reachable_pairs"] != 9:
        raise RuntimeError("Expected independent state slots")
    twins = """
const outputs = [];
const clicks = [];
const child = title => React.createElement(Panel, {title});
React.act(() => root.render(React.createElement(React.StrictMode, null,
  React.createElement("div", null, child("left"), child("right")))));
for (const index of [null,0,2,0,3,2,2,1,3]) {
  if (index !== null) {
    React.act(() => container.querySelectorAll("button")[index].click());
    clicks.push(index);
  }
  outputs.push({clicks:[...clicks], labels:[...container.querySelectorAll("button")].map(b => b.textContent)});
}
console.log(JSON.stringify(outputs));
"""
    emitted = (folder / "original.js").read_text()
    script = driver + "(function(require,exports) {\n" + emitted + twins + "\n})(peers,{});"
    output = subprocess.run(["node", "-"], input=script.encode(), cwd=root, capture_output=True, timeout=15)
    if output.returncode or output.stderr:
        raise RuntimeError(output.stderr)
    for item in json.loads(output.stdout):
        data = {"trees": entry["ir"]["declarations"], "props": {}, "clicks": item["clicks"]}
        actual = subprocess.run(["node", "--permission", "-e", replay], input=json.dumps(data).encode(),
                                check=True, capture_output=True, timeout=5)
        for tree in json.loads(actual.stdout)[1]:
            labels = [button["children"][0]["payload"] for child in tree["children"] for button in child["children"]]
            if labels != item["labels"]:
                raise RuntimeError((item, labels))
    print("Compared two independent mounted instances with React across nine renders")


def check_linked_views(cli, folder, validator):
    views = folder / "linked-views"
    views.mkdir()
    root_component = """import {Match} from "../match";
export default function Page({first, second}: {first: string | null, second: string | null}) {
  return <main><Match value={first}/><Match value={second}/></main>;
}
"""
    match = """import {useMemo, useState} from "react";
import {RegexGroupValue} from "./regex-group-value";
export function Match({value}: {value: string | null}) {
  const [shown, setShown] = useState(false);
  const label = useMemo(() => shown ? "Hide" : "Show", [shown]);
  return <section>
    <button type="button" onClick={() => setShown(v => !v)}>{label}</button>
    {shown ? <RegexGroupValue unmatchedLabel="unmatched" value={value}/> : null}
  </section>;
}
"""
    path = root / "apps/web/app/[locale]/tools/_tools/developer/regex-tester/regex-group-value.tsx"
    group = path.read_text()
    if group.count('value === "" ? "∅" : value') != 1:
        raise RuntimeError("Expected empty group presentation")
    config = {"compilerOptions": {"moduleResolution": "bundler", "module": "ESNext", "jsx": "react-jsx"}}
    for name in ("original", "rewrite", "mutant"):
        side = views / name
        (side / "app").mkdir(parents=True)
        (side / "tsconfig.json").write_text(json.dumps(config))
        (side / "app/page.tsx").write_text(root_component)
        (side / "match.tsx").write_text(match.replace("v => !v", "!shown") if name == "rewrite" else match)
        if name == "original":
            (side / "regex-group-value.tsx").write_text(group)
            continue
        replacement = 'value !== "" ? value : "∅"' if name == "rewrite" else 'value'
        (side / "regex-group-value.tsx").write_text(group.replace('value === "" ? "∅" : value', replacement))
        proc = subprocess.run([cli, "project", views / "original", side], capture_output=True, timeout=45)
        report = json.loads(proc.stdout)
        validator.validate(report)
        (views / f"{name}.json").write_bytes(proc.stdout)
        different = name == "mutant"
        if proc.returncode != int(different) or report["coverage"] != {
                "total": 3, "different": 3 if different else 0, "unresolved": 0,
                "observations": 3, "verified": 0 if different else 3}:
            raise RuntimeError(report["coverage"])
        page = report["files"][0]
        entry = page["linked_jsx"]["entries"][0]
        if entry["ir"]["reachable_pairs"] != 4 or page["snapshots"][0] != page["snapshots"][1]:
            raise RuntimeError("Expected two independent component instances in an unchanged page")
        if different:
            witness = entry["counterexamples"][0]
            if report["project"]["affected_routes"] != ["app/page.js"] or not witness["clicks"]:
                raise RuntimeError(witness)
            if report["changed_files"] != 1 or len(report["project"]["differences"]) != 3:
                raise RuntimeError("Expected one changed file and three observed differences")
        else:
            page["linked_jsx"].pop("linkage")
            if validator.is_valid(report):
                raise RuntimeError("Isolated observations cannot verify a linked application")
    print("Verified all three linked JSX modules and caught a leaf mutation in the unchanged page after interaction")


def check_guard_effects(cli, folder):
    contract = json.loads((here.parent / "changes.schema.json").read_text())
    validator = Draft202012Validator(contract)
    base = folder / "effectful-guards"
    test = "source().ready"
    original = 'export const Probe = source => <b>{source().ready ? branch(1) : branch(0)}</b>;'
    files = []
    for side, text in [("before", original), ("after", original.replace(test, f"!!({test})"))]:
        path = base / side / "probe.tsx"
        path.parent.mkdir(parents=True)
        path.write_text(text)
        files.append(str(path))
    output = subprocess.check_output([cli, "changes", base / "before", base / "after"], timeout=30)
    (base / "comparison.json").write_bytes(output)
    report = json.loads(output)
    validator.validate(report)
    entry = report["changes"][0]["obligations"][0]
    if entry["kind"] != "jsx_guard" or entry["preserved_test"]["negations"] != [0, 2]:
        raise RuntimeError(entry)
    for path, (start, end) in zip(files, entry["preserved_test"]["operand_ranges"], strict=True):
        if Path(path).read_bytes()[start:end] != test.encode():
            raise RuntimeError("Preserved operand range mismatch")
    del entry["preserved_test"]
    if validator.is_valid(report):
        raise RuntimeError("Guard certificate metadata absent")
    project = base / "tsconfig.json"
    project.write_text(json.dumps({"files": files, "compilerOptions": {
        "module": "ESNext", "target": "ESNext", "jsx": "react", "jsxFactory": "make",
        "types": [], "noCheck": True, "rootDir": ".", "outDir": "output"}}))
    subprocess.run(["pnpm", "exec", "tsc", "--project", project], cwd=root, check=True, timeout=60)
    emitted = [(base / "output" / side / "probe.js").read_text().replace("Probe", side)
               for side in ["before", "after"]]
    oracle = """
const trace = [];
function make(tag, props, child) { trace.push("make"); return child; }
function branch(value) { trace.push(value); return value; }
const abrupt = Symbol();
for (const input of [0, -0, NaN, 1n, 0n, "", false, true, undefined, null, Symbol(), abrupt,
                     { [Symbol.toPrimitive]() { throw Error(); } }]) {
  function source() {
    trace.push("call");
    return new Proxy({}, {get(target, key) {
      trace.push(key);
      if (input === abrupt) throw abrupt;
      return input;
    }});
  }
  for (const view of [before, after]) {
    trace.length = 0;
    try {
      if (view(source) !== (input ? 1 : 0)) throw Error();
    } catch (value) {
      if (value !== abrupt || input !== abrupt) throw value;
    }
    const expected = input === abrupt ? ["call","ready"] : ["call","ready",input ? 1 : 0,"make"];
    if (JSON.stringify(trace) !== JSON.stringify(expected)) throw Error();
  }
}
"""
    subprocess.run(["node", "--permission", "--input-type=module", "-"],
                   input=("\n".join(emitted) + oracle).encode(), check=True, timeout=5)
    print("Checked TypeScript JSX guard emission, proxy access, exceptions and branch effects")


def compile_views(base, files):
    project = base / "tsconfig.json"
    project.write_text(json.dumps({"files": list(map(str, files)), "compilerOptions": {
        "module": "ESNext", "target": "ESNext", "jsx": "react", "jsxFactory": "make",
        "types": [], "noCheck": True, "rootDir": ".", "outDir": "output"}}))
    subprocess.run(["pnpm", "exec", "tsc", "--project", project], cwd=root, check=True, timeout=60)


def emit_views(base, files):
    compile_views(base, files)
    return [(base / "output" / side / "view.js").read_text().replace("function View", f"function {side}")
            for side in ["before", "after", "broken"]]


def check_module_thresholds(cli, folder):
    validator = Draft202012Validator(json.loads((here.parent / "changes.schema.json").read_text()))
    base = folder / "jsx-thresholds"
    files = []
    variants = {
        "before": "obj.length > limit",
        "after": "(obj.length > limit) === true",
        "broken": "obj.length >= limit",
        "moved": "limit < obj.length",
        "inlined": "obj.length > 500",
    }
    for side, test in variants.items():
        path = base / side / "view.tsx"
        path.parent.mkdir(parents=True)
        path.write_text(f'''import "./cycle.mjs";
export function View(obj) {{ return <b>{{{test} ? 1 : 0}}</b> }}
export const limit = 500;
function make(tag, props, child) {{ return child }}
''')
        files.append(path)
    for side, code in [("after", 0), ("broken", 1), ("moved", 2), ("inlined", 2)]:
        result = subprocess.run([cli, "changes", base / "before", base / side], capture_output=True, timeout=30)
        report = json.loads(result.stdout)
        validator.validate(report)
        if result.returncode != code or report["status"] != ["SOLVER_VERIFIED", "NOT_EQUIVALENT", "UNSUPPORTED"][code]:
            raise RuntimeError(report)
        if code == 2:
            continue
        entry, = report["changes"][0]["obligations"]
        if entry["kind"] != "jsx_module_order_condition" or validator.is_valid(dict(report, semantic_model="selector-jsx-v7")):
            raise RuntimeError(entry)
        if code == 1:
            witness, = entry["counterexamples"]
            if witness["inputs"] != [{"kind": "number", "payload": "407f400000000000"}]:
                raise RuntimeError(witness)
        del entry["ir"]["numeric_order"][1]["module_read"]
        if validator.is_valid(report):
            raise RuntimeError("Accepted missing module constant reference")
    compile_views(base, files)
    output = base / "output"
    (output / "package.json").write_text('{"type":"module"}')
    for side in variants:
        (output / side / "cycle.mjs").write_text('''import {View} from "./view.js";
const events = [];
try {
  View({get length() {
    events.push("get");
    return {valueOf() { events.push("convert"); return 501 }};
  }});
  events.push("normal");
} catch (err) {
  if (!(err instanceof ReferenceError)) throw err;
  events.push("tdz");
}
export {events};
''')
    script = output / "run.mjs"
    script.write_text((here / "threshold-oracle.js.fixture").read_text())
    subprocess.run(["node", "--permission", f"--allow-fs-read={output}", script], check=True, timeout=5)


def check_path_changes(cli, folder):
    validator = Draft202012Validator(json.loads((here.parent / "changes.schema.json").read_text()))
    base = folder / "jsx-paths"
    tests = [
        ("enabled && obj.ok", "enabled ? obj.ok : false", "enabled && !obj.ok"),
        ("enabled || obj.ok", "!(!enabled && !obj.ok)", "enabled || !obj.ok"),
        ("enabled && obj.ok && false", "enabled ? obj.ok && false : false", "(enabled || obj.ok) && false"),
        ("enabled && read()", "!(!enabled || !read())", "enabled && !read()"),
        ("enabled && obj.ok && read()", "enabled ? obj.ok && read() : false", "enabled && obj.ok && !read()"),
        ("enabled && obj.ok && obj.ok", "enabled && (obj.ok && obj.ok)", "enabled && obj.ok && !obj.ok"),
    ]
    files = []
    for side, expressions in zip(("before", "after", "broken"), zip(*tests, strict=True), strict=True):
        path = base / side / "view.tsx"
        path.parent.mkdir(parents=True)
        path.write_text("\n".join(
            f"function View{i}(enabled, obj, read) {{ return <b>{{({expr}) ? 1 : 0}}</b> }}"
            for i, expr in enumerate(expressions)))
        files.append(path)
    for side, code in [("after", 0), ("broken", 1)]:
        run = subprocess.run([cli, "changes", base / "before", base / side], capture_output=True, timeout=30)
        report = json.loads(run.stdout)
        validator.validate(report)
        (base / f"{side}.json").write_bytes(run.stdout)
        entries = report["changes"][0]["obligations"]
        if run.returncode != code or len(entries) != len(tests) or report["semantic_model"] != "selector-jsx-v7":
            raise RuntimeError(report)
        if validator.is_valid(dict(report, semantic_model="selector-jsx-v6")):
            raise RuntimeError("Accepted paths under an older model")
        for i, entry in enumerate(entries):
            if entry["name"] != f"View{i}" or entry["kind"] != "jsx_path_condition" or (
                entry["status"] != ("NOT_EQUIVALENT" if code else "SOLVER_VERIFIED")
            ):
                raise RuntimeError(entry)
        first = entries[0]["ir"]
        atoms = first.pop("path_atoms")
        if validator.is_valid(report):
            raise RuntimeError("Accepted missing operand correspondence")
        first["path_atoms"] = atoms
    emitted = emit_views(base, files)
    cases = [f"[before{i}, after{i}, broken{i}, {json.dumps(entry['parameters'])}, {json.dumps(entry['counterexamples'][0])}]"
             for i, entry in enumerate(entries)]
    del entries[2]["counterexamples"][0]["effects"]
    if validator.is_valid(report):
        raise RuntimeError("Accepted missing effects")
    oracle = (here / "path-oracle.js.fixture").read_text()
    program = "\n".join(emitted) + "\nconst cases = [" + ",".join(cases) + "];\n" + oracle
    subprocess.run(["node", "--permission", "--input-type=module", "-"], input=program.encode(), check=True, timeout=5)


def check_order_changes(cli, folder):
    validator = Draft202012Validator(json.loads((here.parent / "changes.schema.json").read_text()))
    base = folder / "jsx-order"
    tests = []
    for op, swap, complement in [("<", ">", ">="), ("<=", ">=", ">"), (">", "<", "<="), (">=", "<=", "<")]:
        for a, b in [("obj.length", "0"), ("4294967295", "obj.length")]:
            tests.append((f"{a} {op} {b}", f"{b} {swap} {a}", f"!({a} {complement} {b})"))
    files = []
    for side, expressions in zip(("before", "after", "broken"), zip(*tests, strict=True), strict=True):
        path = base / side / "view.tsx"
        path.parent.mkdir(parents=True)
        path.write_text("\n".join(f"function View{i}(obj) {{ return <b>{{{expr} ? 1 : 0}}</b> }}" for i, expr in enumerate(expressions)))
        files.append(path)
    for side, code in [("after", 0), ("broken", 1)]:
        run = subprocess.run([cli, "changes", base / "before", base / side], capture_output=True, timeout=30)
        report = json.loads(run.stdout)
        validator.validate(report)
        (base / f"{side}.json").write_bytes(run.stdout)
        entries = report["changes"][0]["obligations"]
        if run.returncode != code or len(entries) != len(tests) or report["semantic_model"] != "selector-jsx-v6":
            raise RuntimeError(report)
        if validator.is_valid(dict(report, semantic_model="selector-jsx-v4")):
            raise RuntimeError("Accepted an order comparison under an older model")
        for i, entry in enumerate(entries):
            if entry["name"] != f"View{i}" or entry["kind"] != "jsx_order_condition" or (
                entry["status"] != ("NOT_EQUIVALENT" if code else "SOLVER_VERIFIED")
            ):
                raise RuntimeError(entry)
        del entries[0]["ir"]["numeric_order"]
        if validator.is_valid(report):
            raise RuntimeError("Accepted missing numeric order evidence")
    emitted = emit_views(base, files)
    cases = [f"[before{i}, after{i}, broken{i}, {json.dumps(entry['counterexamples'][0])}]" for i, entry in enumerate(entries)]
    oracle = (here / "order-oracle.js.fixture").read_text()
    program = "\n".join(emitted) + "\nconst cases = [" + ",".join(cases) + "];\n" + oracle
    subprocess.run(["node", "--permission", "--input-type=module", "-"], input=program.encode(), check=True, timeout=5)


def check_branch_changes(cli, folder):
    validator = Draft202012Validator(json.loads((here.parent / "changes.schema.json").read_text()))
    base = folder / "branches"
    predicate = 'export function present(x: unknown) { return typeof x === "string" && x.length > 0; }'
    source = """import {present as test} from './predicate.js';
export async function record(read, write) {
    const x = await read();
    if (test(x)) write(x);
}
export function args(x?: string) {
    return test(x) ? [x] : [];
}
export function constant() {return test(undefined) ? [1] : [];}"""
    files = []
    for name, guard in [("before", "test(x)"), ("after", 'typeof x === "string" && x !== ""'),
                        ("broken", 'typeof x === "string"')]:
        path = base / name / "logic.ts"
        path.parent.mkdir(parents=True)
        fixed = {"before": "test(undefined)", "after": "false", "broken": "true"}
        path.write_text(source.replace("test(x)", guard).replace("test(undefined)", fixed[name]))
        path.with_name("predicate.ts").write_text(predicate)
        files.append(str(path))
    for side, code in [("after", 0), ("broken", 2)]:
        run = subprocess.run([cli, "changes", base / "before", base / side], capture_output=True, timeout=30)
        report = json.loads(run.stdout)
        validator.validate(report)
        (base / f"{side}.json").write_bytes(run.stdout)
        if run.returncode != code or report["semantic_model"] != "selector-branches-v1":
            raise RuntimeError(report)
        entries = report["changes"][0]["obligations"]
        if len(entries) != 3 or any(e["kind"] != "branch_condition" or e["counterexamples"] for e in entries):
            raise RuntimeError(report)
        if validator.is_valid(dict(report, semantic_model="selector-jsx-v8")):
            raise RuntimeError("Accepted branch evidence under an older model")
        if code == 2:
            for entry in entries:
                difference = entry["branch_difference"]
                inputs = [] if entry["name"] == "constant" else [{"kind": "string", "payload": ""}]
                if (entry["status"] != "INCONCLUSIVE" or difference["inputs"] != inputs
                        or difference["original"]["payload"] or not difference["candidate"]["payload"]):
                    raise RuntimeError(entry)
            entries[0]["status"] = "SOLVER_VERIFIED"
            if validator.is_valid(report):
                raise RuntimeError("Accepted a branch disagreement as verified")
        else:
            del entries[0]["linked_helpers"]
            if validator.is_valid(report):
                raise RuntimeError("Accepted a branch without its import evidence")
    project = base / "tsconfig.json"
    project.write_text(json.dumps({"files": files, "compilerOptions": {
        "module": "ESNext", "target": "ESNext", "types": [], "noCheck": True, "rootDir": ".", "outDir": "output"}}))
    subprocess.run(["pnpm", "exec", "tsc", "--project", project], cwd=root, check=True, timeout=60)
    output = (base / "output").resolve()
    (output / "package.json").write_text('{"type":"module"}')
    oracle = """
for (const side of ["before", "after", "broken"]) {
  const {record, args, constant} = await import("./" + side + "/logic.js");
  if (constant().length !== Number(side === "broken")) throw Error("wrong constant guard");
  for (const x of [undefined, null, "", "ok", "💡", -0, NaN, true, 1n, Symbol(), new String("x"),
                   { get length() { throw Error("unexpected read"); } }]) {
    const expected = Number(typeof x === "string" && (side === "broken" || x !== ""));
    const seen = [];
    let reads = 0;
    await record(() => { reads++; return x; }, item => seen.push(item));
    if (reads !== 1 || seen.length !== expected || args(x).length !== expected ||
        (expected && (seen[0] !== x || args(x)[0] !== x))) throw Error("wrong decision");
  }
}
"""
    subprocess.run(["node", "--permission", f"--allow-fs-read={output}", "--input-type=module", "-"],
                   input=oracle.encode(), cwd=output, check=True, timeout=5)
    print("Checked imported branch guards against TypeScript output for calls after await and array returns")


def check_import_changes(cli, folder):
    validator = Draft202012Validator(json.loads((here.parent / "changes.schema.json").read_text()))
    base = folder / "jsx-imports"
    predicate = 'export function present(x: unknown) { return typeof x === "string" && x.length > 0; }'
    source = """import {present as test} from './predicate.js';
export function View(x: unknown) {return <b>{test(x) ? 1 : 0}</b>}
export function Title(obj: any) {return <b>{test(obj.title) ? 1 : 0}</b>}"""
    variants = {
        "before": source,
        "after": source.replace("test(x)", 'typeof x === "string" && x !== ""')
                       .replace("test(obj.title)", "test(obj.title) === true"),
        "broken": source.replace("test(x)", 'typeof x === "string"'),
    }
    files = []
    for side, text in variants.items():
        path = base / side / "view.tsx"
        path.parent.mkdir(parents=True)
        path.write_text(text)
        path.with_name("predicate.ts").write_text(predicate)
        files.append(str(path))
    for side, code in [("after", 0), ("broken", 1)]:
        run = subprocess.run([cli, "changes", base / "before", base / side], capture_output=True, timeout=30)
        report = json.loads(run.stdout)
        validator.validate(report)
        (base / f"{side}.json").write_bytes(run.stdout)
        if run.returncode != code or report["semantic_model"] != "selector-jsx-v5":
            raise RuntimeError(report)
        if validator.is_valid(dict(report, semantic_model="selector-jsx-v4")):
            raise RuntimeError("Accepted a helper with a prior model")
        entries = report["changes"][0]["obligations"]
        if len(entries) != 2 - code:
            raise RuntimeError(report)
        for entry in entries:
            for name, link in zip(("before", side), entry["linked_helpers"], strict=True):
                if link is None:
                    if name == "before" or entry["name"] != "View":
                        raise RuntimeError("Missing helper")
                    continue
                arg = variants[name].encode()[slice(*link["argument"])]
                call = variants[name].encode()[slice(*link["call"])]
                if link["provider_sha256"] != hashlib.sha256(predicate.encode()).hexdigest() or (
                    link["provider"] != "predicate.ts" or link["export"] != "present" or call != b"test(" + arg + b")"
                ):
                    raise RuntimeError("Incorrect import evidence")
        if code == 1:
            witness = entries[0]["counterexamples"][0]
        del entries[0]["linked_helpers"][0]["provider_sha256"]
        if validator.is_valid(report):
            raise RuntimeError("Accepted an unbound helper")
    project = base / "tsconfig.json"
    project.write_text(json.dumps({"files": files, "compilerOptions": {
        "module": "ESNext", "target": "ESNext", "jsx": "react", "jsxFactory": "make",
        "types": [], "noCheck": True, "rootDir": ".", "outDir": "output"}}))
    subprocess.run(["pnpm", "exec", "tsc", "--project", project], cwd=root, check=True, timeout=60)
    output = (base / "output").resolve()
    (output / "package.json").write_text('{"type":"module"}')
    oracle = """
globalThis.make = (tag, props, child) => child;
const before = await import("./before/view.js");
const after = await import("./after/view.js");
const broken = await import("./broken/view.js");
const witness = JSON.parse(process.argv[2]);
const [input] = witness.inputs;
if (input.kind !== "string" || input.payload !== "" ||
    !!before.View(input.payload) !== witness.original.payload ||
    !!broken.View(input.payload) !== witness.candidate.payload) throw Error("failed replay");
const abrupt = Symbol();
for (const x of [undefined, null, "", "ok", "💡", -0, NaN, true, 1n, Symbol(), new String("x"),
                 { get length() { throw Error("unexpected read"); } }, abrupt]) {
  for (const view of [before, after]) {
    const expected = Number(typeof x === "string" && x !== "");
    if (view.View(x) !== expected) throw Error("incorrect branch");
    let reads = 0;
    const obj = { get title() { reads++; if (x === abrupt) throw abrupt; return x; } };
    try {
      if (view.Title(obj) !== expected || x === abrupt) throw Error("incorrect completion");
    } catch (e) {
      if (e !== abrupt || x !== abrupt) throw e;
    }
    if (reads !== 1) throw Error("incorrect getter count");
  }
}
"""
    subprocess.run(["node", "--permission", f"--allow-fs-read={output}", "--input-type=module", "-", json.dumps(witness)],
                   input=oracle.encode(), cwd=output, check=True, timeout=5)
    print("Replayed an imported predicate witness and checked single evaluation in TypeScript output")


def check_effect_changes(cli, folder):
    validator = Draft202012Validator(json.loads((here.parent / "changes.schema.json").read_text()))
    base = folder / "jsx-effects"
    source = 'export function Probe(user) {return <b>{user.role === "admin" ? branch(1) : branch(0)}</b>}'
    variants = {
        "before": source,
        "after": source.replace('user.role === "admin"', '"admin" === user.role'),
        "broken": source.replace('"admin"', '"reader"'),
        "opaque": source.replace('user.role', 'getRole(user)'),
        "unknown": source.replace('user.role', 'getRole(user)').replace('"admin"', '"reader"'),
    }
    files = []
    for side, text in variants.items():
        path = base / side / "probe.tsx"
        path.parent.mkdir(parents=True)
        path.write_text(text)
        files.append(str(path))
    for left, right, code in [("before", "after", 0), ("before", "broken", 1), ("opaque", "unknown", 2)]:
        command = [cli, "changes", base / left, base / right]
        run = subprocess.run(command, capture_output=True, timeout=30)
        report = json.loads(run.stdout)
        validator.validate(report)
        (base / f"{right}.json").write_bytes(run.stdout)
        entry = report["changes"][0]["obligations"][0]
        if run.returncode != code or entry["status"] != ["SOLVER_VERIFIED", "NOT_EQUIVALENT", "INCONCLUSIVE"][code]:
            raise RuntimeError(report)
        if entry["kind"] != "jsx_effect_condition" or validator.is_valid(dict(report, semantic_model="selector-jsx-v3")):
            raise RuntimeError("Expected an effect obligation with current semantics")
        proof = entry["preserved_operation"]
        for side, (start, end) in zip((left, right), proof["operand_ranges"], strict=True):
            operand = variants[side].encode()[start:end]
            if hashlib.sha256(operand).hexdigest() != proof["operand_sha256"]:
                raise RuntimeError("Incorrect operation range")
        if code == 1:
            witness = entry["counterexamples"][0]
            proof["receiver"] = None
            if validator.is_valid(report):
                raise RuntimeError("Accepted a difference without a receiver")
        if code == 2 and (entry["counterexamples"] or "continuation_difference" not in entry):
            raise RuntimeError("Unreachable call result treated as a witness")
        del entry["preserved_operation"]
        if validator.is_valid(report):
            raise RuntimeError("Missing operation evidence")
    project = base / "tsconfig.json"
    project.write_text(json.dumps({"files": files, "compilerOptions": {
        "module": "ESNext", "target": "ESNext", "jsx": "react", "jsxFactory": "make",
        "types": [], "noCheck": True, "rootDir": ".", "outDir": "output"}}))
    subprocess.run(["pnpm", "exec", "tsc", "--project", project], cwd=root, check=True, timeout=60)
    emitted = [(base / "output" / side / "probe.js").read_text().replace("Probe", side)
               for side in ["before", "after", "broken"]]
    oracle = """
const trace = [];
function make(tag, props, child) { trace.push("make"); return child; }
function branch(n) { trace.push(n); return n; }
const abrupt = Symbol();
const witness = JSON.parse(process.argv[2]);
function run(view, input) {
  trace.length = 0;
  const user = new Proxy({}, { get(target, key) {
    if (trace.length) throw Error("repeated access");
    trace.push(key);
    if (input === abrupt) throw abrupt;
    return input;
  }});
  try {
    return view(user);
  } catch (v) {
    if (v !== abrupt) throw v;
    return v;
  }
}
for (const value of [undefined, null, true, -0, NaN, "admin", "reader", 1n, Symbol(), abrupt,
                     { [Symbol.toPrimitive]() { throw Error(); } }]) {
  for (const view of [before,after]) {
    const actual = run(view, value);
    const expected = value === abrupt ? abrupt : Number(value === "admin");
    if (actual !== expected) throw Error("changed branch");
    const events = value === abrupt ? ["role"] : ["role",expected,"make"];
    if (JSON.stringify(trace) !== JSON.stringify(events)) throw Error("changed trace");
  }
}
if (!!run(before,witness.inputs[0].payload) !== witness.original.payload ||
    !!run(broken,witness.inputs[0].payload) !== witness.candidate.payload) throw Error("failed replay");
"""
    subprocess.run(["node", "--permission", "--input-type=module", "-", json.dumps(witness)],
                   input=("\n".join(emitted) + oracle).encode(), check=True, timeout=5)
    print("Replayed a property witness and checked effects, abrupt completion and uncertain call outcomes")


def check_jsx_changes(cli, folder):
    contract = json.loads((here.parent / "changes.schema.json").read_text())
    validator = Draft202012Validator(contract)
    base = folder / "jsx-changes"
    original = """export function Control(input: Flags) {
  const {current} = input;
  const [playing] = read(input);
  return <section>{[current].map(function render(item) {
    const selected = item;
    return <button active={current && !playing} matched={selected === playing}>
      {current && playing ? "pause" : "play"}
    </button>;
  })}</section>;
}"""
    rewrite = original.replace("current && playing", "playing && current").replace("!playing", "(!playing)")
    rewrite = rewrite.replace("selected === playing", "playing === selected")
    mutation = rewrite.replace("playing && current", "playing || current")
    files = []
    for name, text in [("original", original), ("rewrite", rewrite), ("mutation", mutation)]:
        directory = base / name
        directory.mkdir(parents=True)
        file = directory / "control.tsx"
        file.write_text(text)
        files.append(str(file))
    for name, code in [("rewrite", 0), ("mutation", 1)]:
        proc = subprocess.run([cli, "changes", base / "original", base / name], capture_output=True, timeout=30)
        report = json.loads(proc.stdout)
        validator.validate(report)
        (base / f"{name}.json").write_bytes(proc.stdout)
        entries = report["changes"][0]["obligations"]
        if proc.returncode != code or [e["kind"] for e in entries] != ["jsx_value", "jsx_value", "jsx_condition"]:
            raise RuntimeError(report)
        if report["semantic_model"] != "selector-jsx-v4" or entries[1]["parameters"] != ["playing", "selected"]:
            raise RuntimeError("Missing nested binding comparison")
        if validator.is_valid(dict(report, semantic_model="selector-js-v2")):
            raise RuntimeError("JSX expression treated as an isolated function")
        if validator.is_valid(dict(report, semantic_model="selector-jsx-v1")):
            raise RuntimeError("Local reads accepted under parameter-only semantics")
        if any(v["kind"] != "const" for side in entries[1]["site_bindings"] for v in side.values()):
            raise RuntimeError("Expected a callback constant and an enclosing constant")
        if code:
            witness = entries[2]["counterexamples"][0]
            if entries[2]["parameters"] != ["current", "playing"] or any(v["kind"] != "boolean" for v in witness["inputs"]):
                raise RuntimeError(witness)
    project = base / "tsconfig.json"
    project.write_text(json.dumps({"files": files, "compilerOptions": {
        "module": "ESNext", "target": "ESNext", "jsx": "react", "jsxFactory": "make",
        "types": [], "noCheck": True, "rootDir": ".", "outDir": "output"}}))
    subprocess.run(["pnpm", "exec", "tsc", "--project", project], cwd=root, check=True, timeout=60)
    emitted = [(base / "output" / name / "control.js").read_text().replace("Control", name)
               for name in ["original", "rewrite", "mutation"]]
    oracle = """
function make(tag, props, child) {
  return tag === "section" ? child[0] : [props.active, child, props.matched];
}
let reads = 0;
function read(input) { reads++; return [input.playing]; }
const values = [undefined, null, false, true, 0, -0, NaN, -1, 0n, 1n, Infinity, -Infinity, Symbol(), Symbol(), "", "ok", {}, new Proxy({}, {get() { throw Error(); }})];
for (const current of values) for (const playing of values) {
  const input = {current, playing};
  const [a,x,p] = original(input);
  const [b,y,q] = rewrite(input);
  const [c,z,r] = mutation(input);
  if (p !== (current === playing) || p !== q || q !== r) throw Error("changed strict equality");
  if (reads !== 3) throw Error("changed initializer count");
  reads = 0;
  if (!Object.is(a,b) || !Object.is(b,c) || x !== y || (x !== z) !== (!!current !== !!playing)) throw Error();
}
const [current, playing] = JSON.parse(process.argv[2]);
process.stdout.write(JSON.stringify([original({current, playing})[1], mutation({current, playing})[1]]));
"""
    inputs = json.dumps([v["payload"] for v in witness["inputs"]])
    result = subprocess.check_output(["node", "--permission", "--input-type=module", "-", inputs],
                                     input=("\n".join(emitted) + oracle).encode(), timeout=5)
    if json.loads(result) != ["play", "pause"]:
        raise RuntimeError(result)
    print("Verified nested JSX sites and checked 324 input pairs and the reported counterexample against TypeScript emission")


def check_changes(cli, folder):
    contract = json.loads((here.parent / "changes.schema.json").read_text())
    Draft202012Validator.check_schema(contract)
    validator = Draft202012Validator(contract)
    sources = json.loads(subprocess.check_output(
        ["node", "-"], input=(here / "selectors.js.fixture").read_bytes(), timeout=15))
    base = folder / "changes"
    for side, source in zip(["original", "rewrite", "mutation"], sources, strict=True):
        path = base / side
        path.mkdir(parents=True)
        (path / "selectors.js").write_text(source)
        (path / "ui.tsx").write_text("import 'external'; start();")
    for name, code, status in [("rewrite", 0, "SOLVER_VERIFIED"), ("mutation", 1, "NOT_EQUIVALENT")]:
        proc = subprocess.run([cli, "changes", base / "original", base / name], capture_output=True, timeout=40)
        report = json.loads(proc.stdout)
        validator.validate(report)
        (base / f"{name}.json").write_bytes(proc.stdout)
        obligations = report["changes"][0]["obligations"]
        if proc.returncode != code or report["status"] != status or len(obligations) != 3:
            raise RuntimeError(report)
        if code:
            witness = obligations[0]["counterexamples"][0]
            if (witness["inputs"] != [{"kind": "string", "payload": "H"}]
                    or witness["original"]["payload"] != "S" or witness["candidate"]["payload"] != "H"):
                raise RuntimeError(witness)
            if validator.is_valid(dict(report, status="SOLVER_VERIFIED")):
                raise RuntimeError("Failed selector accepted as verified")
        else:
            obligations.clear()
            if validator.is_valid(report):
                raise RuntimeError("Empty selector evidence accepted as verified")
    print("Verified three replacements, checked trusted sources in Node and reproduced the H route regression")


def check_emission(cli, folder):
    changes = json.loads((here.parent / "changes.schema.json").read_text())
    registry = Registry().with_resource(changes["$id"], Resource.from_contents(changes))
    contract = json.loads((here.parent / "emission.schema.json").read_text())
    Draft202012Validator.check_schema(contract)
    validator = Draft202012Validator(contract, registry=registry)
    base = folder / "emission"
    selectors = {
        "original": 'return route === "H" ? "S" : route',
        "same": 'return route === "H" ? "S" : route',
        "rewrite": 'if (route === "H") return "S"; return route',
        "broken": 'return route',
    }
    outputs = {}
    for side, body in selectors.items():
        source = base / side / "source"
        source.mkdir(parents=True)
        files = {
            "page.tsx": 'export function Page(){return <main>hello</main>}' if side == "original" else (
                'import type * as React from "react"; export function Page(): React.JSX.Element {return <main>hello</main>}'),
            "route.mts": f'export function normalize(route: string){{{body}}}',
            "effect.js": 'throw new Error("do not evaluate")',
            "index.ts": 'import "./effect.js"; export { Page } from "./page.js"',
            "layout.jsx": 'export default function Layout(){return <section/>}',
            "extra.mjs": 'export const name = "extra"',
        }
        for name, text in files.items():
            (source / name).write_text(text)
        (source / "tsconfig.json").write_text('{"extends":"./absent.json"}')
        project = source.parent / "manual.json"
        project.write_text(json.dumps({"files": [f"source/{name}" for name in files], "compilerOptions": {
            "module": "ESNext", "target": "ESNext", "moduleDetection": "force", "jsx": "react-jsx",
            "verbatimModuleSyntax": True, "isolatedModules": True, "allowJs": True, "noCheck": True,
            "noResolve": True, "types": [], "noEmitOnError": True, "newLine": "lf",
            "rootDir": "source", "outDir": "out"}}))
        subprocess.run(["pnpm", "exec", "tsc", "--project", project], cwd=root, check=True, timeout=60)
        outputs[side] = {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in (source.parent / "out").iterdir()}
        if side == "original":
            continue
        proc = subprocess.run([cli, "emission", base / "original/source", source], capture_output=True, timeout=60)
        report = json.loads(proc.stdout)
        validator.validate(report)
        (base / f"{side}.json").write_bytes(proc.stdout)
        wanted = {"same": "PROVEN_EQUIVALENT", "rewrite": "SOLVER_VERIFIED", "broken": "NOT_EQUIVALENT"}
        if proc.returncode != int(side == "broken") or report["status"] != wanted[side]:
            raise RuntimeError(report)
        if report["coverage"]["modules"] != [6, 6] or report["coverage"]["identical_emission"] != 1:
            raise RuntimeError(report)
        for row in report["changes"]:
            if row["emitted_sha256"] != [outputs[k][row["runtime_path"]] for k in ("original", side)]:
                raise RuntimeError(row)
        if side == "same":
            if outputs["original"] != outputs[side] or "selector_evidence" in report:
                raise RuntimeError("Identity must match independent TypeScript emission")
        else:
            if validator.is_valid(dict(report, status="PROVEN_EQUIVALENT")):
                raise RuntimeError("Accepted a selector result as output identity")
            without_evidence = report.copy()
            del without_evidence["selector_evidence"]
            if validator.is_valid(without_evidence):
                raise RuntimeError("Accepted a missing solver report")
        report["compiler"]["options"]["jsx"] = "preserve"
        if validator.is_valid(report):
            raise RuntimeError("Accepted a modified compiler profile")
    print("Checked pinned TypeScript emission, mixed solver results and a route mutation against independent output")


def check_string_probes(cli, folder, validator):
    base = folder / "string-probes"
    roots = [base / name / "source" for name in ("before", "after")]
    emission = json.loads((here.parent / "emission.schema.json").read_bytes())
    words = ("key", "ask", "false", "seeds", "books", "skies", "stone", "skills", "s", "k")
    emitted = []
    for path, flags in zip(roots, ("i", "iu"), strict=True):
        path.mkdir(parents=True)
        lines = [
            'const decimal = /^\\d+$/;',
            'function clean(text: string) {return text.trim()}',
            r'export function normalize(s: string) {const t=s.trim(); if (!t || /^[a-z][a-z\d+.-]*:/'
            + flags + r'.test(t)) return t; return `https://${t}`}',
            r'export function cooked(s: string) {return `\u{1f600}\n${s}${null}${Number.NaN}${false}${undefined}`}'
            if flags == "i" else "export function cooked(s: string) {return true + s}",
            r'export function image(f: File) {return f.type.startsWith("image/") || '
            + r'/\.(?:png|jpe?g|webp|gif|bmp|avif|svg|ico|tiff?)$/' + flags + r'.test(f.name)}',
            'export function special(f: any) {return f.constructor.endsWith("yes") || f.__proto__.includes("'
            + ("old" if flags == "i" else "new") + '")}',
            'export function unchanged(s: string) {return /^A$/i.test(s)}',
            f'export function cell(text: string) {{ const t = clean(text); if (decimal.test(t)) return Number(t); '
            f'if (/^false$/{flags}.test(t)) return false; return text }}',
        ]
        for i, word in enumerate(words):
            lines.append(f'export function test{i}(s: string) {{return /^{word}$/{flags}.test(clean(s))}}')
        (path / "input.mts").write_text("\n".join(lines))
        config = path.parent / "config.json"
        config.write_text(json.dumps({"files": ["source/input.mts"],
                                      "compilerOptions": emission["properties"]["compiler"]["const"]["options"]}))
        subprocess.run(["pnpm", "exec", "tsc", "--project", config], cwd=root, check=True, timeout=60)
        emitted.append((path.parent / "out/input.mjs").read_bytes())
    proc = subprocess.run([cli, "emission", "--runtime", *roots], capture_output=True, timeout=60)
    report = json.loads(proc.stdout)
    validator.validate(report)
    (base / "result.json").write_bytes(proc.stdout)
    if (proc.returncode != 1 or report["status"] != "NOT_EQUIVALENT" or report["coverage"]["unresolved"]
            or report["coverage"]["different"] != 1 or report["string_replay"]["confirmed_exports"] != len(words) + 5):
        raise RuntimeError("Missing independent module replay")
    probes = report["string_probes"]
    row, = probes["files"]
    if probes["status"] != "NOT_EQUIVALENT" or probes["different_exports"] != len(words) + 5:
        raise RuntimeError(probes)
    if row["emitted_sha256"] != [hashlib.sha256(data).hexdigest() for data in emitted]:
        raise RuntimeError("Probe inputs differ from standalone emission")
    exports = ["cell", "normalize", "cooked", "image", "special", *[f"test{i}" for i in range(len(words))]]
    entries = {e["name"]: e for e in row["entries"]}
    if entries["unchanged"]["status"] != "TESTED_ONLY" or entries["unchanged"]["counterexamples"]:
        raise RuntimeError("No witness must never earn verification credit")
    witnesses = [entries[name]["counterexamples"][0] for name in exports]
    if witnesses[0]["inputs"][0]["payload"] != "fal\u017fe" or not entries["cell"]["skipped"]:
        raise RuntimeError(entries["cell"])
    inputs = [w["inputs"][0]["payload"] for w in witnesses]
    if inputs[3] != {"name": ".ſvg", "type": ""} or "__proto__" not in inputs[4]:
        raise RuntimeError("Expected file and own property witnesses")
    driver = f'const samples = JSON.parse({json.dumps(json.dumps(inputs))}).map(s => typeof s === "string" ? s : '
    driver += 'Object.freeze(Object.assign(Object.create(null),s)));'
    driver += 'if(image(new File([],samples[3].name,{type:samples[3].type}))!==image(samples[3])) throw Error("File");'
    driver += f'console.log(JSON.stringify([{",".join(exports)}].map((f,i)=>f(samples[i]))))'
    for i, key in enumerate(("original", "candidate")):
        for name in exports:
            start, end = entries[name]["declarations"][i]
            if not emitted[i][start:end].startswith(f"function {name}(".encode()):
                raise RuntimeError("Witness points at the wrong declaration")
        expected = [w[key]["payload"] for w in witnesses]
        for engine in (["node", "--permission", "--input-type=module", "-"], ["bun", "-"]):
            actual = subprocess.run(engine, input=emitted[i] + driver.encode(), capture_output=True, check=True, timeout=5)
            if json.loads(actual.stdout) != expected:
                raise RuntimeError(actual.stdout)
    for edit in (dict(probes, status="TESTED_ONLY"), dict(probes, files=[]), dict(probes, different_exports=0)):
        if validator.is_valid(dict(report, string_probes=edit)):
            raise RuntimeError("Accepted inconsistent export witnesses")
    if validator.is_valid(dict(report, string_probes=dict(probes, schema_version="parity.string-probes.v1"))):
        raise RuntimeError("Accepted records under the legacy string-only profile")
    argument = witnesses[3]["inputs"][0]
    for payload in ({}, {"name": None}, {"name": {"value": "nested"}}, {str(i): "" for i in range(5)}):
        argument["payload"] = payload
        if validator.is_valid(report):
            raise RuntimeError("Accepted malformed record")
    argument["payload"] = inputs[3]
    entries["cell"]["counterexamples"] = []
    if validator.is_valid(report):
        raise RuntimeError("Accepted missing export witness")
    print(f"Replayed {len(exports)} Unicode, template and record witnesses against independent TypeScript output on Node and Bun")


def check_regexp_policy(cli, folder, validator, emission):
    roots = [folder / "regexp" / side / "source" for side in ("original", "candidate")]
    data = []
    source = r"""export function match(x: unknown) {
  const label = "😀";
  return [label, /([a-z]+)(\d+)?|(\s+)/.exec(x), /^(?:\w|一)+$/.test(x)];
}"""
    for i, path in enumerate(roots):
        path.mkdir(parents=True)
        (path / "entry.mts").write_text(source.replace("/.", "/u.") if i else source)
        config = path.parent / "config.json"
        config.write_text(json.dumps({"files": ["source/entry.mts"],
                                      "compilerOptions": emission["properties"]["compiler"]["const"]["options"]}))
        subprocess.run(["pnpm", "exec", "tsc", "--project", config], cwd=root, check=True, timeout=60)
        data.append((path.parent / "out/entry.mjs").read_bytes())
    proc = subprocess.run([cli, "emission", "--runtime", "--assume-regexp-intrinsics", *roots],
                          capture_output=True, timeout=60, check=True)
    report = json.loads(proc.stdout)
    validator.validate(report)
    row, = report["changes"]
    if report["evidence_kind"] != "runtime_regexp_equivalence" or row["method"] != "regexp_equivalence":
        raise RuntimeError(report)
    sites = row["regexp_sites"]
    if [s["method"] for s in sites] != ["exec", "test"] or any(s["unicode_side"] != 1 for s in sites):
        raise RuntimeError(sites)
    for side, code in enumerate(data):
        if hashlib.sha256(code).hexdigest() != row["emitted_sha256"][side]:
            raise RuntimeError("Incorrect source hash")
        for site in sites:
            start, end = site["literals"][side]
            if code[start] != 47 or not code[start:end].endswith(b"/u" if side else b"/"):
                raise RuntimeError("Wrong literal offsets")
    clean = data[1]
    for site in reversed(sites):
        offset = site["literals"][1][1] - 1
        clean = clean[:offset] + clean[offset+1:]
    if clean != data[0] or hashlib.sha256(clean).hexdigest() != row["canonical_sha256"]:
        raise RuntimeError("Regexp evidence failed to reconstruct the original")
    for altered in (dict(report, semantic_model="isolated-esm-runtime-v3"),
                    dict(report, assumptions=report["assumptions"][:-1]),
                    dict(report, assume_regexp_intrinsics=False),
                    dict(report, evidence_kind="runtime_syntax_identity"),
                    dict(report, coverage=dict(report["coverage"], regexp_equivalence=0)),
                    dict(report, changes=[dict(row, regexp_sites=[])])):
        if validator.is_valid(altered):
            raise RuntimeError("Accepted a mislabeled RegExp guarantee")
    driver = r"""
function observe(match, value) {
  const hints = [];
  const input = {[Symbol.toPrimitive](hint){hints.push(hint); return value}};
  try {
    const [label, result, test] = match(input);
    if (hints.join() !== "string,string") throw Error("coercion count");
    return JSON.stringify([label,test,result,result?.index,result?.input,result?.groups]);
  } catch (error) {
    if (typeof value !== "symbol" || !(error instanceof TypeError) || hints.join() !== "string") throw error;
    return "threw";
  }
}
const atoms = ["", "a", "0", "a5", " ", "\uFEFF", "\n", "\u017f", "一", "😀", "\ud800", "\udfff"];
for (const left of atoms) for (const middle of atoms) for (const right of atoms) {
  const s = left + middle + right;
  if (observe(before,s) !== observe(after,s)) throw Error("different result");
}
if (observe(before, Symbol()) !== observe(after, Symbol())) throw Error("completion");
if (before("😀a")[1].index !== 2 || after("😀a")[1].index !== 2) throw Error("UTF-16 index");
RegExp.prototype.exec = function () {return this.unicode ? [] : null};
if (before("a")[2] === after("a")[2]) throw Error("expected intrinsic dependency");
"""
    code = data[0].replace(b"function match(", b"function before(") + data[1].replace(b"function match(", b"function after(")
    for engine in (["node", "--permission", "--input-type=module", "-"], ["bun", "-"]):
        subprocess.run(engine, input=code + driver.encode(), check=True, timeout=8)
    print("Checked 1728 RegExp inputs, captures, UTF-16 offsets, abrupt coercion and overridden exec on Node and Bun")


def check_call_groups(cli, folder, validator, emission):
    roots = [folder / "groups" / side / "source" for side in ("original", "candidate")]
    source = """export function view(choose, fail) {
    const trace = ["😀"];
    function item(value) {
        trace.push(value);
        if (value === fail) throw value;
        return value;
    }
    function render(left, right) {trace.push(left.icon + right)}
    try {render({icon: item(1)}, choose ? item(2) : item(3))}
    catch (error) {trace.push(-error)}
    return trace;
}"""
    data = []
    for i, path in enumerate(roots):
        path.mkdir(parents=True)
        code = source
        for value in [1, 2, 3]:
            if value % 2 == i:
                call = f"item({value})"
                code = code.replace(call, f"({call})")
        (path / "entry.mts").write_text(code)
        config = path.parent / "config.json"
        config.write_text(json.dumps({"files": ["source/entry.mts"],
                                      "compilerOptions": emission["properties"]["compiler"]["const"]["options"]}))
        subprocess.run(["pnpm", "exec", "tsc", "--project", config], cwd=root, check=True, timeout=60)
        data.append((path.parent / "out/entry.mjs").read_bytes())
    proc = subprocess.run([cli, "emission", "--runtime", *roots], capture_output=True, timeout=60, check=True)
    report = json.loads(proc.stdout)
    validator.validate(report)
    row, = report["changes"]
    if row["method"] != "call_group_identity" or [len(groups) for groups in row["group_bytes"]] != [1, 2]:
        raise RuntimeError(report)
    driver = """
for (const choose of [false,true]) for (const fail of [0,1,2,3]) {
  const right = choose ? 2 : 3;
  const expected = fail === 1 ? ["😀",1,-1] : ["😀",1,right,fail === right ? -fail : 1+right];
  if (JSON.stringify(view(choose,fail)) !== JSON.stringify(expected)) throw Error("wrong trace");
}
"""
    for i, code in enumerate(data):
        clean = bytearray(code)
        for offset in sorted((p for pair in row["group_bytes"][i] for p in pair), reverse=True):
            if clean.pop(offset) not in b"()":
                raise RuntimeError("Wrong call group offset")
        if (hashlib.sha256(code).hexdigest() != row["emitted_sha256"][i]
                or hashlib.sha256(clean).hexdigest() != row["canonical_sha256"]):
            raise RuntimeError("Wrong call group digest")
        for engine in (["node", "--permission", "--input-type=module", "-"], ["bun", "-"]):
            for body in (code, clean):
                subprocess.run(engine, input=body + driver.encode(), check=True, timeout=5)
    for altered in (dict(report, semantic_model="isolated-esm-runtime-v2"),
                    dict(report, coverage=dict(report["coverage"], call_group_identity=0)),
                    dict(report, evidence_kind="runtime_binding_identity"),
                    dict(report, changes=[dict(row, group_bytes=[[], []])]),
                    dict(report, changes=[dict(row, removed_lines=[[], [[0, 3]]])])):
        if validator.is_valid(altered):
            raise RuntimeError("Accepted inconsistent call group evidence")
    print("Checked grouped call offsets, branch order and abrupt completions on Node and Bun")


def check_comment_lines(cli, folder, validator, emission):
    roots = [folder / "comments" / side / "source" for side in ("original", "candidate")]
    data = []
    for i, path in enumerate(roots):
        path.mkdir(parents=True)
        comment = ("// café 😀\n", "/* old\n * text */\n")[i]
        source = comment + 'export function value(x: string) {\n return\n' + comment + ' x;\n}\n'
        (path / "entry.mts").write_text(source)
        config = path.parent / "config.json"
        config.write_text(json.dumps({"files": ["source/entry.mts"],
                                      "compilerOptions": emission["properties"]["compiler"]["const"]["options"]}))
        subprocess.run(["pnpm", "exec", "tsc", "--project", config], cwd=root, check=True, timeout=60)
        data.append((path.parent / "out/entry.mjs").read_bytes())
    proc = subprocess.run([cli, "emission", "--runtime", *roots], capture_output=True, timeout=60, check=True)
    report = json.loads(proc.stdout)
    validator.validate(report)
    row, = report["changes"]
    if report["coverage"]["comment_identity"] != 1 or row["method"] != "comment_identity":
        raise RuntimeError(report)
    for i, code in enumerate(data):
        if hashlib.sha256(code).hexdigest() != row["emitted_sha256"][i]:
            raise RuntimeError("Lost original compiler output")
        clean = code
        if not row["removed_lines"][i]:
            raise RuntimeError("Missing standalone comment")
        for start, end in reversed(row["removed_lines"][i]):
            if (start and code[start - 1] != 10) or code[end - 1] != 10:
                raise RuntimeError("Incomplete line")
            if not code[start:end].strip().startswith((b"//", b"/*")):
                raise RuntimeError("Wrong byte offsets")
            clean = clean[:start] + clean[end:]
        if hashlib.sha256(clean).hexdigest() != row["canonical_sha256"]:
            raise RuntimeError("Different normalized bytes")
        for engine in (["node", "--permission", "--input-type=module", "-"], ["bun", "-"]):
            for body in (code, clean):
                subprocess.run(engine, input=body + b'\nif (value("x") !== undefined) throw Error("ASI");',
                               check=True, timeout=5)
    for altered in (dict(report, semantic_model="isolated-esm-runtime-v1"),
                    dict(report, coverage=dict(report["coverage"], comment_identity=0)),
                    dict(report, evidence_kind="runtime_binding_identity"),
                    dict(report, changes=[dict(row, removed_lines=[[], []])]),
                    dict(report, changes=[dict(row, comma_bytes=[[2], []])])):
        if validator.is_valid(altered):
            raise RuntimeError("Accepted inconsistent standalone comment evidence")
    print("Checked UTF-8 comment ranges and return line breaks against TypeScript, Node and Bun")


def check_callback_completion(report, validator, roots):
    evidence = report["callback_checks"]
    proof = here.parents[1] / "parity-core/proofs/Callback.lean"
    if hashlib.sha256(proof.read_bytes()).hexdigest() != evidence["abstract_rule"]["sha256"]:
        raise RuntimeError("Callback theorem digest mismatch")
    source, = report["async_probes"]["files"]
    row, = evidence["files"]
    for key in ("runtime_path", "emitted_sha256"):
        if source[key] != row[key]:
            raise RuntimeError("Unbound callback file")
    data = [(path.parent / "out/entry.mjs").read_bytes() for path in roots]
    for site, baseline in zip(row["sites"], source["sites"], strict=True):
        if site["calls"] != baseline["calls"] or site["callbacks"] != baseline["callbacks"]:
            raise RuntimeError("Unbound callback locations")
        for index, check in enumerate(site["checks"]):
            if check["method"] != ("identical" if index else "tail_completion"):
                raise RuntimeError(site)
            for side, code in enumerate(data):
                start, end = site["callbacks"][side][index]
                common = code[start:start + check["common_bytes"]]
                if hashlib.sha256(common).hexdigest() != check["common_sha256"]:
                    raise RuntimeError("Wrong callback prefix")
                tail = check["tails"][side]
                if side or index:
                    if tail is not None:
                        raise RuntimeError("Unexpected tail edit")
                elif not (start < tail[0] < tail[1] < end and code[slice(*tail)] == b"return undefined;"):
                    raise RuntimeError(tail)
    for edit in (dict(evidence, assumptions=[]), dict(evidence, files=[]),
                 dict(evidence, abstract_rule=dict(evidence["abstract_rule"], checked_during_emission=True)),
                 dict(evidence, files=[dict(row, sites=[dict(row["sites"][0], checks=[])])])):
        if validator.is_valid(dict(report, callback_checks=edit)):
            raise RuntimeError("Accepted unscoped callback evidence")
    isolated = []
    for side, code in enumerate(data):
        start, end = row["sites"][0]["callbacks"][side][0]
        isolated.append(code[start:end].decode())
    driver = 'const pair = [' + ','.join(isolated) + '];\n' + """
const log = [];
const token = {};
let total = 0;
for (const callback of pair) {
  for (const input of [0, -0, NaN, Infinity, undefined, null, false, token]) {
    const x = {get value(){ log.push("read"); if (input === token) throw token; return input; }};
    log.length = 0;
    let value;
    try { value = callback(x); }
    catch(e){ if(e !== token || input !== token) throw e; value = token; }
    if (!Object.is(value, input === 0 || input === token ? input : undefined)) throw Error("return");
    if (log.join() !== (input === 0 || input === token ? "read,finally" : "read,finally,fulfill")) throw Error("effects");
    total++;
  }
}
if(total !== 16)throw Error("missing callback cases");
"""
    for engine in (["node", "--permission", "--input-type=module", "-"], ["bun", "-"]):
        subprocess.run(engine, input=driver, cwd=roots[0].parent, text=True, timeout=15, check=True)
    print("Checked callback completion, signed zero, effects, throwing getters and finally on Node and Bun")


def check_async_probes(cli, folder, validator, emission):
    roots = [folder / "async" / side / "source" for side in ("original", "candidate")]
    helper = """export async function settle(p, success, failure) {
        let v;
        try { v = await p; }
        catch (e) { if (!failure) throw e; failure(e); return; }
        await success(v);
    }"""
    for i, path in enumerate(roots):
        path.mkdir(parents=True)
        (path / "helper.mts").write_text(helper)
        (path / "loader.mts").write_text("export async function load(reject) { if (reject) throw 1; return 1 }")
        code = 'import {load as read} from "./loader.mjs";\nexport const label = "😀";\n'
        if i:
            code += 'import {settle as wait} from "./helper.mjs";\n'
        for kind, value in [("native", "read(reject)"), ("unknown", "p")]:
            for n in (1, 2):
                name = f"{kind}_{n}"
                tail = "" if i else "return undefined;"
                callbacks = ("function ok_" + name + "(x){"
                             "if (x && typeof x === 'object') {try {const v=x.value; if(v===0)return v;}"
                             "finally {log.push('finally')}} log.push('fulfill');" + tail + "}")
                if n == 2:
                    callbacks += ', function(){ log.push("reject") }'
                registration = f"wait({value}, {callbacks})" if i else f"{value}.then({callbacks})"
                code += f"export function {name}(p: Promise<number>, reject, log) {{return {registration}}}\n"
        (path / "entry.mts").write_text(code)
        config = path.parent / "config.json"
        config.write_text(json.dumps({"files": ["source/entry.mts", "source/helper.mts", "source/loader.mts"],
                                      "compilerOptions": emission["properties"]["compiler"]["const"]["options"]}))
        subprocess.run(["pnpm", "exec", "tsc", "--project", config], cwd=root, check=True, timeout=60)
    proc = subprocess.run([cli, "emission", "--runtime", *roots], capture_output=True, timeout=60)
    report = json.loads(proc.stdout)
    validator.validate(report)
    probe = report["async_probes"]
    row, = probe["files"]
    if (proc.returncode != 1 or report["status"] != "NOT_EQUIVALENT" or report["coverage"]["unresolved"]
            or report["evidence_kind"] != "runtime_loading_replay"
            or report["changes"][0]["replay"]["denied"] != "./helper.mjs"
            or probe["truncated"] or probe["skipped"] or len(row["sites"]) != 4):
        raise RuntimeError(report)
    check_callback_completion(report, validator, roots)
    traces = probe["profiles"]
    if set(traces) != {"native_1", "native_2", "unknown_1", "unknown_2"}:
        raise RuntimeError(traces)
    for profile, rows in traces.items():
        grouped, = [case for case in rows if case["scenario"] == "observed_all"]
        if (grouped["original"][-2:] != ["observer", "checkpoint_3"] or
                grouped["candidate"][-2:] != ["checkpoint_3", "observer"]):
            raise RuntimeError(grouped)
        observed, = [case for case in rows if case["scenario"] == "observed_fulfillment"]
        if (observed["original"] != ["returned", "fulfill", "checkpoint", "observer", "checkpoint_2"]
                or observed["candidate"] != ["returned", "fulfill", "checkpoint", "checkpoint_2", "observer"]):
            raise RuntimeError(observed)
        for case in rows:
            if (case["original"] != case["candidate"]) != case["different"] or case["different"] == case["scenario"].startswith("native_"):
                raise RuntimeError(case)
    for side, path in enumerate(roots):
        out = path.parent / "out"
        data = (out / "entry.mjs").read_bytes()
        if hashlib.sha256(data).hexdigest() != row["emitted_sha256"][side]:
            raise RuntimeError(row)
        for site in row["sites"]:
            if site["result_use"] != ["return", "return"]:
                raise RuntimeError(site)
            start, end = site["callbacks"][side][0]
            if not data[start:end].startswith(b"function ok_" + site["profile"].encode() + b"("):
                raise RuntimeError(site)
            for decl in (site["helper"], site["producers"][side]):
                if decl:
                    provider = (out / decl["path"]).read_bytes()
                    left, right = decl["declaration"]
                    if (hashlib.sha256(provider).hexdigest() != decl["sha256"] or
                            hashlib.sha256(provider[left:right]).hexdigest() != decl["declaration_sha256"] or
                            not provider[left:right].startswith(b"async function " + decl["name"].encode() + b"(")):
                        raise RuntimeError(decl)
        driver = """
import * as entries from "./entry.mjs";
for (const [profile, rows] of Object.entries(cases)) {
  for (const row of rows) {
    const events = [];
    const fail = row.scenario === "native_rejection";
    let p;
    if (profile.startsWith("unknown")) p = fail ? Promise.reject(1) : Promise.resolve(1);
    if (row.scenario === "throwing_getter") p = {get then(){events.push("then_get"); throw Error()}};
    if (row.scenario === "sync_thenable") p = {then(f){events.push("then_call"); f(42); return Promise.resolve()}};
    const base = Promise.prototype.then;
    if (row.scenario === "instrumented_then") Promise.prototype.then = function(a,b){
      events.push("then_call"); return base.call(this,a,b);
    };
    try {
      const result = entries[profile](p,fail,events);
      events.push("returned");
      const observe=row.scenario.startsWith("observed_");
      if (row.scenario==="observed_all") {
        void (async () => {
          await Promise.all([Promise.resolve(), result]);
          events.push("observer");
        })();
      } else {
        base.call(result,observe ? ()=>events.push("observer") : undefined,()=>{});
      }
    } catch { events.push("threw"); }
    Promise.prototype.then = base;
    queueMicrotask(()=>{
      events.push("checkpoint");
      if(row.scenario.startsWith("observed_")) queueMicrotask(()=>{
        events.push("checkpoint_2");
        if(row.scenario==="observed_all") queueMicrotask(()=>events.push("checkpoint_3"));
      });
    });
    await new Promise(resolve=>setTimeout(resolve,0));
    if (JSON.stringify(events) !== JSON.stringify(row[side])) throw Error(JSON.stringify({row,side,events}));
  }
}
"""
        program = f"const cases={json.dumps(traces)},side={json.dumps(['original','candidate'][side])};\n" + driver
        for engine in (["node", "--permission", f"--allow-fs-read={out}", "--input-type=module", "-"], ["bun", "-"]):
            subprocess.run(engine, input=program, cwd=out, text=True, timeout=15, check=True)
    for edit in (dict(probe, status="PROVEN_EQUIVALENT"), dict(probe, interpreter_sha256=""),
                 dict(probe, profiles={}), dict(probe, files=[dict(row, sites=[dict(row["sites"][0], profile="unknown_2")])])):
        if validator.is_valid(dict(report, async_probes=edit)):
            raise RuntimeError("Accepted invalid async evidence")
    print("Checked async registration traces against 24 TypeScript scenarios per side on Node and Bun")


def check_callback_modules(cli, folder, validator, emission):
    roots = [folder / "callback" / side / "source" for side in ("original", "candidate")]
    data = []
    for i, path in enumerate(roots):
        path.mkdir(parents=True)
        code = """export function register({p, x}) {
    const label = '😀';
    return p.catch(function done() {
        if (x) throw x;
        p.log(label);
        return undefined;
    });
}"""
        if i:
            code = code.replace("{p, x}", "{p, x,}").replace("return undefined;", "")
        (path / "entry.mts").write_text(code)
        config = path.parent / "config.json"
        config.write_text(json.dumps({"files": ["source/entry.mts"],
                                      "compilerOptions": emission["properties"]["compiler"]["const"]["options"]}))
        subprocess.run(["pnpm", "exec", "tsc", "--project", config], cwd=root, check=True, timeout=60)
        data.append((path.parent / "out/entry.mjs").read_bytes())

    def compare(flags, status):
        proc = subprocess.run([cli, "emission", "--runtime", *flags, *roots], capture_output=True, timeout=60)
        report = json.loads(proc.stdout)
        validator.validate(report)
        if report["status"] != status or proc.returncode != (0 if status == "PROVEN_EQUIVALENT" else 2):
            raise RuntimeError(report)
        return report

    flag, regex = "--assume-global-undefined", "--assume-regexp-intrinsics"
    compare([], "UNSUPPORTED")
    compare([regex], "UNSUPPORTED")
    report = compare([flag], "PROVEN_EQUIVALENT")
    row, = report["changes"]
    proof = row["callback"]
    if (report["coverage"]["callback_equivalence"] != 1 or report["evidence_kind"] != "runtime_callback_equivalence"
            or not proof["comma_bytes"][1] or row["canonical_sha256"] != row["emitted_sha256"][0]):
        raise RuntimeError(report)
    regions = []
    for side, code in enumerate(data):
        if hashlib.sha256(code).hexdigest() != row["emitted_sha256"][side]:
            raise RuntimeError(row)
        for pos in reversed(proof["comma_bytes"][side]):
            if code[pos] != 44:
                raise RuntimeError("Expected binding comma")
            code = code[:pos] + code[pos + 1:]
        if hashlib.sha256(code).hexdigest() != proof["intermediate_sha256"][side]:
            raise RuntimeError(proof)
        start, end = proof["callbacks"][side]
        common = code[start:start + proof["check"]["common_bytes"]]
        if hashlib.sha256(common).hexdigest() != proof["check"]["common_sha256"]:
            raise RuntimeError(common)
        regions.append((code[:start], common, code[end:]))
    if regions[0] != regions[1]:
        raise RuntimeError("Unverified changes outside callback")
    driver = """
const events = [];
const p = {log(x){events.push(x)},catch(f){
  if (f.name !== "done" || f.length !== 0 || f.call(null) !== undefined) throw Error();
  const obj = new f();
  if (!(obj instanceof f)) throw Error();
  return f();
}};
if (register({p, x:0}) !== undefined || events.join("") !== "😀😀😀") throw Error();
try { register({p, x:42}); throw Error(); } catch (e) { if(e !== 42)throw e; }
"""
    for engine in (["node", "--permission", "--input-type=module", "-"], ["bun", "-"]):
        for code in data:
            subprocess.run(engine, input=code + driver.encode(), cwd=folder, check=True, timeout=15)
    for altered in (dict(report, assume_global_undefined=False), dict(report, assumptions=report["assumptions"][:-1]),
                    dict(report, semantic_model="isolated-esm-runtime-v3"),
                    dict(report, coverage=dict(report["coverage"], callback_equivalence=0)),
                    dict(report, changes=[dict(row, callback=dict(proof, check={"status": "UNSUPPORTED", "diagnostic": "x"}))]),
                    dict(report, evidence_kind="runtime_syntax_identity")):
        if validator.is_valid(altered):
            raise RuntimeError("Accepted inconsistent callback evidence")
    for i, path in enumerate(roots):
        (path / "other.mts").write_text("export const test = x => /a/" + ("u" if i else "") + ".test(x)")
    for flags in ([flag, regex], [regex, flag]):
        combined = compare(flags, "PROVEN_EQUIVALENT")
        if combined["evidence_kind"] != "runtime_regexp_callback_equivalence":
            raise RuntimeError(combined)
    (roots[1] / "entry.mts").write_text((roots[1] / "entry.mts").read_text() + "\nstart();")
    compare([flag, regex], "UNSUPPORTED")
    print("Checked combined callback and comma edits, construction, throws and assumption policies on Node and Bun")


def check_runtime(cli, folder):
    changes = json.loads((here.parent / "changes.schema.json").read_bytes())
    emission = json.loads((here.parent / "emission.schema.json").read_bytes())
    registry = Registry().with_resources((s["$id"], Resource.from_contents(s)) for s in (changes, emission))
    contract = json.loads((here.parent / "runtime.schema.json").read_bytes())
    Draft202012Validator.check_schema(contract)
    validator = Draft202012Validator(contract, registry=registry)
    check_callback_modules(cli, folder, validator, emission)
    check_async_probes(cli, folder, validator, emission)
    check_joins(cli, folder, validator, emission)
    check_batches(cli, folder, validator, emission)
    check_batch_effects(cli, folder, validator, emission)
    check_data_props(cli, folder, validator, emission)
    check_array_callbacks(cli, folder, validator, emission)
    check_array_forward(cli, folder, validator, emission)
    check_array_composition(cli, folder, validator, emission)
    check_producers(cli, folder, validator, emission)
    check_linked_keys(cli, folder, validator, emission)
    check_render_paths(cli, folder, validator, emission)
    check_static_renders(cli, folder, emission)
    check_linked_renders(cli, folder)
    check_linked_exec(cli, folder)
    check_linked_callbacks(cli, folder)
    check_component_inputs(cli, folder)
    check_async_entries(cli, folder)
    check_host_changes(cli, folder, validator, emission)
    check_host_returns(cli, folder, validator, emission)
    check_role_queries(cli, folder, validator, emission)
    check_subtree_queries(cli, folder, validator, emission)
    check_list_queries(cli, folder, validator)
    check_list_visits(cli, folder, validator)
    check_emitted_conditions(cli, folder, validator)
    check_range_writes(cli, folder, validator, emission, schema)
    check_choices(cli, folder, validator, emission, schema)
    check_choice_proofs(cli, folder)
    check_panels(cli, folder, validator, emission, schema)
    proof = json.loads((here.parent / "host-proof.schema.json").read_bytes())
    Draft202012Validator.check_schema(proof)
    proof_registry = registry.with_resource(contract["$id"], Resource.from_contents(contract))
    check_host_proofs(cli, folder, Draft202012Validator(proof, registry=proof_registry))
    check_mapped_returns(cli, folder, validator, Draft202012Validator(proof, registry=proof_registry), emission)
    check_string_probes(cli, folder, validator)
    check_rotation(cli, folder, validator)
    check_comment_lines(cli, folder, validator, emission)
    check_call_groups(cli, folder, validator, emission)
    check_layout(cli, folder, validator, emission)
    check_repair(cli, folder, validator)
    check_dispatch(cli, folder)
    check_regexp_exec(cli, folder)
    check_loading(cli, folder)
    check_captures(cli, folder)
    check_properties(cli, folder)
    check_closed_bindings(cli, folder, emission)
    check_record_flow(cli, folder)
    check_projections(cli)
    check_nullable(cli)
    check_guarded_calls(cli, folder, emission)
    check_esm_links(cli, folder, emission)
    check_initialization(cli, folder, emission)
    check_package_entries(cli, folder, emission)
    check_package_resolution(cli, folder, emission)
    check_discarded_returns(cli, folder, validator, emission)
    check_linked_returns(cli, folder, validator, emission)
    pages = json.loads((here.parent / "page-proof.schema.json").read_bytes())
    Draft202012Validator.check_schema(pages)
    check_query_projections(cli, folder, validator, emission, Draft202012Validator(pages, registry=proof_registry))
    registrations = json.loads((here.parent / "registration-proof.schema.json").read_bytes())
    Draft202012Validator.check_schema(registrations)
    check_registrations(cli, folder, validator, emission, Draft202012Validator(registrations, registry=proof_registry))
    scripts = json.loads((here.parent / "script-proof.schema.json").read_bytes())
    Draft202012Validator.check_schema(scripts)
    check_scripts(cli, folder, validator, emission, Draft202012Validator(scripts, registry=proof_registry))
    loaders = json.loads((here.parent / "loader-proof.schema.json").read_bytes())
    Draft202012Validator.check_schema(loaders)
    check_loaders(cli, folder, validator, emission, Draft202012Validator(loaders, registry=proof_registry))
    prop_links = json.loads((here.parent / "prop-proof.schema.json").read_bytes())
    Draft202012Validator.check_schema(prop_links)
    check_application_graph(cli, folder)
    check_prop_links(cli, folder, validator, emission, Draft202012Validator(prop_links, registry=proof_registry))
    check_routes(cli, folder, validator)
    controls = json.loads((here.parent / "control-proof.schema.json").read_bytes())
    Draft202012Validator.check_schema(controls)
    check_controls(cli, folder, validator, emission, Draft202012Validator(controls, registry=proof_registry))
    interactions = json.loads((here.parent / "interaction-proof.schema.json").read_bytes())
    Draft202012Validator.check_schema(interactions)
    check_interactions(cli, folder, validator, emission, Draft202012Validator(interactions, registry=proof_registry))
    check_regexp_policy(cli, folder, validator, emission)
    check_string_calls(cli, folder, validator, emission)
    check_unicode_runs(cli, folder, validator, emission)
    check_consumers(cli, folder, validator, emission)
    check_stored_patterns(cli, folder, validator, emission)
    base = folder / "runtime"
    roots = [base / side / "source" for side in ("original", "candidate")]
    emitted = []
    driver = """
const log = [];
function key(){log.push("key");return "b"}
function fallback(){log.push("default");return 2}
const traces = [];
for (const mode of ["null","missing","value","throw"]) {
  log.length = 0;
  const data = mode === "null" ? null : new Proxy({a: {x: 1}, b: mode === "value" ? 9 : undefined}, {
    get(obj, k){log.push(k); if (mode === "throw" && k === "b") throw Error("stop"); return obj[k]}
  });
  try {log.push(render(data))} catch (error) {log.push(error.name)}
  traces.push([...log]);
}
console.log(JSON.stringify([traces, Function.prototype.toString.call(render)]));
"""
    expected = [["TypeError"], ["a", "key", "b", "default", 3], ["a", "key", "b", 10],
                ["a", "key", "b", "Error"]]
    reflected = {}
    for path, comma in zip(roots, ("", ","), strict=True):
        path.mkdir(parents=True)
        module = f'export function render({{a: {{x{comma}}}, [key()]: β = fallback(){comma}}}){{return x + β}}'
        (path / "view.mts").write_text(module)
        (path / "route.ts").write_text('export function pick(x: unknown){return x === "H" ? "S" : x}')
        config = path.parent / "config.json"
        config.write_text(json.dumps({"files": ["source/view.mts"],
                                      "compilerOptions": emission["properties"]["compiler"]["const"]["options"]}))
        subprocess.run(["pnpm", "exec", "tsc", "--project", config], cwd=root, check=True, timeout=60)
        code = (path.parent / "out/view.mjs").read_bytes()
        emitted.append(code)
        body = code.decode().removeprefix("export ")
        program = json.dumps('"use strict";\n' + body + driver)
        for engine in (["node", "--permission", "-"], ["bun", "-"]):
            result = subprocess.run(engine, input=f'new Function({program})();'.encode(),
                                    capture_output=True, check=True, timeout=5)
            traces, source_text = json.loads(result.stdout)
            if traces != expected or source_text != body.strip():
                raise RuntimeError(result.stdout)
            reflected.setdefault(engine[0], set()).add(source_text)
    if any(len(texts) != 2 for texts in reflected.values()):
        raise RuntimeError("Source reflection should distinguish the original and edited functions")

    def compare(name, status, code):
        result = subprocess.run([cli, "emission", "--runtime", *roots], capture_output=True, timeout=60)
        report = json.loads(result.stdout)
        validator.validate(report)
        (base / f"{name}.json").write_bytes(result.stdout)
        if report["status"] != status or result.returncode != code:
            raise RuntimeError(report)
        return report

    report = compare("structural", "PROVEN_EQUIVALENT", 0)
    row, = report["changes"]
    if row["emitted_sha256"] != [hashlib.sha256(js).hexdigest() for js in emitted]:
        raise RuntimeError("Runtime report lost raw compiler evidence")
    positions = row["comma_bytes"]
    if positions[0] or len(positions[1]) != 2:
        raise RuntimeError(row)
    restored = bytearray(emitted[1])
    for offset in reversed(positions[1]):
        if restored.pop(offset) != ord(","):
            raise RuntimeError("Incorrect UTF-8 byte position")
    if restored != emitted[0] or row["canonical_sha256"] != row["emitted_sha256"][0]:
        raise RuntimeError("Failed to reproduce binding normalization")
    for altered in (dict(report, evidence_kind="emitted_byte_identity"), dict(report, assumptions=["none"]),
                    dict(report, changes=[dict(row, comma_bytes=[[], []])]),
                    dict(report, coverage=dict(report["coverage"], binding_identity=0))):
        if validator.is_valid(altered):
            raise RuntimeError("Accepted a mislabeled runtime report")
    for body, status, code in [('if(x === "H")return "S";return x', "SOLVER_VERIFIED", 0),
                               ('return x', "NOT_EQUIVALENT", 1)]:
        (roots[1] / "route.ts").write_text(f'export function pick(x: unknown){{{body}}}')
        mixed = compare(status, status, code)
        if mixed["comparison_snapshot_sha256"] != mixed["selector_evidence"]["snapshot_sha256"]:
            raise RuntimeError("Selector evidence disconnected from normalized modules")
        if mixed["coverage"]["binding_identity"] != 1 or mixed["coverage"]["changed"] != 2:
            raise RuntimeError(mixed)
    print("Checked binding comma offsets, mixed solver evidence and abrupt completions on Node and Bun")


def check_build(cli, folder):
    check_batch()
    check_commits(cli, folder)
    check_promises(folder)
    check_exports(cli, folder, compile_views)
    check_async_exits(cli, folder, compile_views)
    check_reactions(cli, folder, compile_views)
    check_browser()
    check_home()
    check_home_hosts()
    check_csp(cli, folder)
    source_tree = folder / "source"
    source_tree.mkdir()
    playback = source_tree / "playback.ts"
    playback.write_bytes((here / "playback.ts.fixture").read_bytes())
    project = folder / "playback.json"
    project.write_text(json.dumps({
        "compilerOptions": {"target": "ESNext", "module": "ESNext", "strict": True, "types": [],
                            "outDir": "emitted", "rootDir": "source"},
        "files": ["source/playback.ts"],
    }))
    subprocess.run(["pnpm", "exec", "tsc", "--project", project], cwd=root, check=True, timeout=60)
    percentage = next(Path(p) for p in modules if p.endswith("/percentage.ts"))
    cases = [
        ("playback-build", playback, folder / "emitted/playback.js", 0, (3, 0, 0)),
        ("playback-rewrite", playback, here / "playback-rewrite.js.fixture", 0, (3, 0, 0)),
        ("playback-regression", playback, here / "playback-regression.js.fixture", 1, (1, 2, 0)),
        ("percentage-build", percentage, (folder / percentage).with_suffix(".js"), 2, (4, 0, 2)),
    ]
    validator, build_schema, application_schema = module_schema()
    check_rounding(cli, folder, validator)
    check_products(cli, folder, application_schema)
    check_application(cli, folder, percentage, application_schema)
    check_project(cli, folder, application_schema)
    check_clock(cli, folder, application_schema)
    check_next(cli, folder, application_schema)
    check_jsx(cli, folder)
    check_hooks(cli, folder)
    check_linked_views(cli, folder, application_schema)
    check_changes(cli, folder)
    check_emission(cli, folder)
    check_runtime(cli, folder)
    check_jsx_changes(cli, folder)
    check_guard_effects(cli, folder)
    check_effect_changes(cli, folder)
    check_import_changes(cli, folder)
    check_branch_changes(cli, folder)
    check_props(cli, folder)
    check_order_changes(cli, folder)
    check_path_changes(cli, folder)
    check_module_thresholds(cli, folder)
    output = subprocess.check_output([cli, "check", source_tree, folder / "emitted", "--assume-immutable-records"],
                                     cwd=root, timeout=30)
    build = json.loads(output)
    build_schema.validate(build)
    if build["coverage"]["verified"] != 1 or build["files"][0]["module"]["coverage"]["verified"] != 3:
        raise RuntimeError(build)
    (folder / "build.json").write_bytes(output)
    for case, source, candidate, code, (verified, different, unresolved) in cases:
        assumption = "--assume-numeric-intrinsics" if source == percentage else "--assume-immutable-records"
        process = subprocess.run([cli, "compare", source, candidate, assumption], cwd=root,
                                 capture_output=True, timeout=40)
        report = json.loads(process.stdout)
        validator.validate(report)
        expected = dict(total=verified + different + unresolved, verified=verified,
                        different=different, unresolved=unresolved)
        if process.returncode != code or report["coverage"] != expected:
            raise RuntimeError(report)
        if report["source_sha256"] != [hashlib.sha256((root / p).read_bytes()).hexdigest() for p in (source, candidate)]:
            raise RuntimeError("module evidence must bind both snapshots")
        entries = report["entries"]
        if [e["name"] for e in entries] != sorted({e["name"] for e in entries}) or len(entries) != expected["total"]:
            raise RuntimeError("duplicate, missing or unordered declarations")
        for entry in entries:
            if "observations" not in entry:
                continue
            shape = entry["shape"]
            paths = [[]]
            if shape["kind"] == "record":
                paths = [[key] for key in shape["keys"]]
            elif shape["kind"] == "array":
                paths = [[i] for i in range(shape["length"])]
            if [o["observation_path"] for o in entry["observations"]] != paths:
                raise RuntimeError("incomplete observation coverage")
            for observation in entry["observations"]:
                if observation["function"] != entry["name"] or observation["domain_source"] != "default":
                    raise RuntimeError(observation)
                if case.endswith("-build") and not observation["structural_identity"]:
                    raise RuntimeError(observation)
        if code and validator.is_valid(dict(report, status="SOLVER_VERIFIED")):
            raise RuntimeError("incomplete module accepted as verified")
        if code == 1:
            differences = [(e["name"], o["observation_path"]) for e in entries
                           for o in e["observations"] if o["status"] == "NOT_EQUIVALENT"]
            if differences != [("advance", ["playing"]), ("queuePreview", [0])]:
                raise RuntimeError(differences)
        (folder / f"{case}.json").write_text(json.dumps(report, indent=2) + "\n")
        print(f'{case:20} {report["status"]:16} {report["duration_ms"]:8.2f} ms   {expected}')


def main():
    parser = argparse.ArgumentParser(description='Check live declarations, their TypeScript emission, rewrites and regressions.')
    parser.add_argument("--release", action="store_true")
    parser.add_argument("--output", type=Path, help="fresh directory for full JSON evidence and emitted modules")
    args = parser.parse_args()
    cli = root / "target" / ("release" if args.release else "debug") / "parity"
    if args.output:
        args.output.mkdir()
    timings = {}
    with tempfile.TemporaryDirectory() as tmp:
        folder = (args.output or Path(tmp)).resolve()
        compile_modules(folder)
        check_build(cli, folder)
        check_web_states(cli, root, folder)
        settings = (here / "settings.ts.fixture").relative_to(root)
        for path, functions in [*modules.items(), (settings, ["selectLimit"])]:
            for name in functions:
                for case in ("emitted", "rewrites", "regressions"):
                    if path == settings and case == "emitted":
                        continue
                    candidate = (folder / path).with_suffix(".js") if case == "emitted" else (here / f"{case}.ts.fixture").relative_to(root)
                    report = compare(cli, path, candidate, name, case)
                    if args.output:
                        (folder / f"{name}-{case}.json").write_text(json.dumps(report, indent=2) + "\n")
                    timings.setdefault(case, []).append(report["duration_ms"])
                    print(f'{name:20} {case:12} {report["status"]:16} {report["duration_ms"]:8.2f} ms')
    for case, values in timings.items():
        print(f"{case}   {len(values)} checks   median {median(values):.2f} ms")


if __name__ == "__main__":
    main()
