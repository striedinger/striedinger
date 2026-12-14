from browser_cases import reject
from csp_runtime import HERE
from promise_witness import (EMITTED, HELPER, NODE, SOURCE, TRANSLATOR, WORKER, build,
                             observe, select, source_name)


def prefix(name, side):
    path = "../" * name.count("/") + HELPER.removesuffix(".js")
    return 'import { consume } from "' + path + '";' if side else ""


def check_promises(folder):
    harness = (HERE / "promise-witness.mjs.fixture").read_bytes()
    helper = folder / "consume.js"
    helper.write_text("export async function consume(p, fn) { await fn(await p) }")
    for side, call in enumerate(("pending.then(done)", "consume(pending, done)")):
        api = folder / f"worker-{side}.js"
        worker = """
export function serveWorkerRequests(handle) {
    self.addEventListener("message", ({data: {id, request}}) => {
        const pending = handle(request)
        function done(response) { self.postMessage({id, response}) }
        CALL.catch(e => self.postMessage({id, error:e.message}))
    })
}
"""
        api.write_text(prefix(WORKER, side) + worker.replace("CALL", call))
        modules = {WORKER: api, HELPER: helper}
        for mode in ("ordinary", "reject", "throw", "forward"):
            observe(folder / f"worker-{side}-{mode}", WORKER, modules, mode, harness, side)
        reject(observe, folder / f"mutant-{side}", WORKER, modules, "throw", harness, 1 - side)
        translator = """
let pending
export function retainTranslators() {
    function done(session) { session.destroy() }
    return () => { CALL.catch(() => {}) }
}
export async function translateMessage(text, sourceLanguage, targetLanguage) {
    pending = Translator.create({sourceLanguage, targetLanguage})
    return (await pending).translate(text)
}
"""
        api = folder / f"translator-{side}.js"
        api.write_text(prefix(TRANSLATOR, side) +
                       translator.replace("CALL", call))
        for mode in ("ordinary", "throw", "forward"):
            observe(folder / f"translator-{side}-{mode}", TRANSLATOR, {TRANSLATOR: api, HELPER: helper}, mode, harness, side)
    row = {"runtime_path": WORKER, "source_sha256": SOURCE[WORKER], "emitted_sha256": EMITTED[WORKER],
           "status": "UNSUPPORTED", "method": "selector", "paths": [source_name(WORKER)] * 2}
    group = {"runtime_path": WORKER, "sites": [], "emitted_sha256": EMITTED[WORKER]}
    probes = {"node": NODE, "truncated": False, "files": [group]}
    report = {"semantic_model": "isolated-esm-runtime-v3", "async_probes": probes, "changes": [row]}
    reject(select, report)
    reject(select, dict(report, async_probes=dict(probes, files=[group, group])))
    for edit in (dict(status="PROVEN_EQUIVALENT"), dict(emitted_sha256=EMITTED[WORKER][::-1]),
                 dict(paths=["different.ts"] * 2), dict(source_sha256=SOURCE[TRANSLATOR])):
        if select(dict(report, changes=[dict(row, **edit)])):
            raise RuntimeError("Stale Promise input")
    if select(dict(report, assume_global_undefined=True)) or select(dict(report, async_probes=dict(probes, truncated=True))):
        raise RuntimeError("Accepted another model or truncated analysis")
    reject(build, folder, {}, {WORKER: {}}, {"candidate": "other"}, lambda _: b"throw 1;")
    print("Checked Promise hosts, ordinary and rejecting controls, own then effects and stale evidence")
