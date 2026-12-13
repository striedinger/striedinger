import hashlib
import json
import subprocess


def check_producers(cli, folder, validator, emission):
    roots = [folder / "producers" / side / "source" for side in ("original", "candidate")]
    for i, path in enumerate(roots):
        path.mkdir(parents=True)
        (path / "helper.mts").write_text("""export async function receive(p, yes, no) {
          let value;
          try { value = await p; } catch (e) { if (!no) throw e; no(e); return; }
          await yes(value);
        }""")
        old = """export async function publish(text: string) {
          try {
            const api = navigator.clipboard;
            if (typeof api?.writeText === "function") { await api.writeText(text); return true; }
          } catch {}
          const element = document.createElement("textarea");
          element.style.position = "fixed";
          element.value = text;
          document.body.append(element);
          element.select();
          try { return document.execCommand("copy"); } finally { element.remove(); }
        }"""
        new = """export async function publish(text: string) {
          try {
            const api = navigator.clipboard;
            if (!api) return false;
            await api.writeText(text);
            return true;
          } catch { return false; }
        }"""
        (path / "publish.mts").write_text(new if i else old)
        loop = "for await (const i of items())" if i else "for(let i=0; i<1; i++)"
        (path / "work.mts").write_text("""
        async function* items(){yield 0}
        export async function run(token: AbortSignal, record) {
            """ + loop + """ {
                token.throwIfAborted();
                record("start");
                await i;
                record("complete");
            }
        }
        """)
        source = """import {publish as post} from "./publish.mjs";
        import {run} from "./work.mjs";
        import {receive} from "./helper.mjs";
        export const label = "λ😀";
        """
        for name, expr in [("notice", "post(text)"), ("badge", "post(other)"), ("done", "run(token, record)")]:
            handler = f"function {name}(ok){{if(ok) update()}}"
            source += (f"receive({expr},{handler});" if i else f"{expr}.then({handler});")
        (path / "entry.mts").write_text(source)
        cfg = path.parent / "config.json"
        cfg.write_text(json.dumps(dict(files=[str(f) for f in sorted(path.glob("*.mts"))],
                                       compilerOptions=emission["properties"]["compiler"]["const"]["options"])))
        subprocess.run(["pnpm", "exec", "tsc", "--project", cfg], check=True, timeout=30)
    proc = subprocess.run([cli, "emission", "--runtime", *roots], capture_output=True, timeout=60)
    report = json.loads(proc.stdout)
    validator.validate(report)
    probes = report["producer_probes"]
    if proc.returncode != 2 or report["status"] != "UNSUPPORTED" or report["coverage"]["unresolved"] != 3:
        raise RuntimeError(report)
    groups = {p["observation"]["kind"]: p for p in probes["pairs"]}
    publication = groups["clipboard"]
    iteration = groups["iteration"]["observation"]
    copies = publication["observation"]["cases"]
    replay = probes["iteration_replay"]
    if (len(probes["pairs"]) != 2 or len(publication["registrations"]) != 2 or
            [c["different"] for c in copies] != [True, False, True] or iteration["abort_parameter"] != 0):
        raise RuntimeError(probes)
    for n, path in enumerate(roots):
        out = path.parent / "out"
        caller = (out / "entry.mjs").read_bytes()
        for site in publication["registrations"]:
            if caller[slice(*site["fulfillment_guards"][n])] != b"ok":
                raise RuntimeError(site)
        for pair in groups.values():
            producer = pair["producers"][n]
            if hashlib.sha256((out / producer["path"]).read_bytes()).hexdigest() != producer["sha256"]:
                raise RuntimeError(producer)
        work = (out / "work.mjs").read_bytes()
        if work[slice(*iteration["abort_calls"][n])] != b"token.throwIfAborted()":
            raise RuntimeError(iteration)
        driver = """
const document = {
  createElement(){events.push("create");return {style:{}, select(){events.push("select")}, remove(){events.push("remove")}}},
  body:{append(){events.push("append")}},
  execCommand(){events.push("copy");return true}
};
const navigator = {};
let events;
for (const row of copies) {
  events = [];
  navigator.clipboard = row.scenario === "missing" ? undefined : {
    async writeText(text){events.push("write_text");if(row.scenario === "rejected") throw Error()}
  };
  const result = await publish("sample");
  if(JSON.stringify({events,result}) !== JSON.stringify(row[side])) throw Error(JSON.stringify({row,events,result}));
}
for (const row of schedules) {
  events = [];
  const control = new AbortController();
  const token = {throwIfAborted(){events.push("enter"); if(row.guarded) control.signal.throwIfAborted()}};
  function cancel(){events.push("cancel");control.abort()}
  const pending = run(token, event => events.push(event));
  events.push("returned");
  if(row.scenario === "immediate") cancel();
  if(row.scenario === "microtask") queueMicrotask(cancel);
  try { await pending; events.push("fulfilled") }
  catch(error) { if(error !== control.signal.reason) throw error; events.push("aborted") }
  if(JSON.stringify(events) !== JSON.stringify(row[side])) throw Error(JSON.stringify({row,events,side}));
}
"""
        args = json.dumps(dict(copies=copies, side=("original", "candidate")[n], schedules=replay["cases"]))
        code = (out / "publish.mjs").read_text() + work.decode() + "const {copies,side,schedules}=" + args + ";\n" + driver
        for engine in (["node", "--permission", "--input-type=module", "-"], ["bun", "-"]):
            subprocess.run(engine, input=code, cwd=out, text=True, check=True, timeout=10)
    for edit in (dict(probes, status="PROVEN_EQUIVALENT"), dict(probes, assumptions=[]),
                 dict(probes, pairs=[publication]), dict(probes, iteration_replay=dict(replay, fixture_sha256="")),
                 dict(probes, iteration_replay=dict(replay, status="TIMEOUT")),
                 dict(probes, pairs=[dict(groups["iteration"], observation=dict(iteration, abort_calls=None))])):
        if validator.is_valid(dict(report, producer_probes=edit)):
            raise RuntimeError("Inconsistent producer report")
    print("Checked changed producer links, clipboard traces and six async iteration schedules on Node and Bun")
