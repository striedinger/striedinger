from copy import deepcopy
from pathlib import Path
import tempfile

from browser_build import MODEL, check_model, classify, compare_pages, project
from home_rewrite import compare_builds


def reject(function, *args):
    try:
        function(*args)
    except ValueError:
        return
    raise RuntimeError("Unexpected evidence was accepted")


def check_observations():
    start = {"lang": "en", "path": "/?from=test#intro", "heading": "Hi there! 👋 I'm Hugo Striedinger",
             "locale_cookies": []}
    end = {"lang": "es", "path": "/es?from=test#intro", "heading": "¡Hola! 👋 Soy Hugo Striedinger",
           "locale_cookies": ["es"]}
    native = {"mode": "native", "initial": start, "final": end, "store": True, "actions": [],
              "responses": [], "blocked": [], "errors": [], "events": [["pointerup", "en"], ["click", "es"]]}
    fallback = dict(native, mode="fallback", store=False)
    abort = dict(fallback, mode="abort")
    deferred = dict(native, events=[["pointerup", "en"], ["click", "en"]])
    server = dict(deferred, mode="fallback", store=False, actions=["/?from=test"], responses=[200])
    failed = dict(server, mode="abort", final=start, responses=[], errors=[["TypeError", "Failed to fetch"]])
    pair = [[native, fallback, abort], [deferred, server, failed]]
    trial = {"source_listing_sha256": "source", "chromium": "test", "entries": 30,
             "react_compiler": True, "concurrent_router_queue": True, "source_sha256": "a", "runs": pair[1]}
    verified = {"source_sha256": ["a", "b"]}
    changed = dict(deepcopy(trial), source_sha256="b")
    changed["runs"][2]["final"] = end
    observed = compare_builds([trial, changed], verified)
    if observed != {"status": "NOT_EQUIVALENT", "mode": "abort", "field": "final", "original": start, "candidate": end}:
        raise RuntimeError("Missed production flow mutation")
    reject(compare_builds, [trial, trial], verified)
    reject(compare_builds, [trial, dict(changed, runs=[])], verified)
    result = classify(pair)
    if (result["native"]["final"] != "TESTED_ONLY" or result["fallback"]["events"] != "NOT_EQUIVALENT"
            or result["abort"]["final"] != "NOT_EQUIVALENT"):
        raise RuntimeError(result)
    reject(classify, pair[:1])
    reject(classify, [pair[0], pair[1][:-1]])
    for index, changes in [(0, {"events": native["events"]}), (1, {"responses": [500]}),
                           (2, {"errors": []}), (2, {"final": end}), (2, {"actions": []}), (2, {"store": True})]:
        mutation = deepcopy(pair)
        mutation[1][index].update(changes)
        reject(classify, mutation)


def check_projection(web):
    app = web / ".next/server/app"
    app.mkdir(parents=True)
    source = '<title>Title</title><button aria-label="a">A&amp;B</button><script>throw 1</script>'
    data = '<script type="application/ld+json">{"name":"one"}</script>'

    def snapshot(name, html):
        (app / "home.html").write_text(html)
        output = web / name
        project(web, output)
        return output

    before = snapshot("before", source + data)
    same = snapshot("after", source.replace("throw 1", "throw 2") + data)
    if compare_pages(before, same)["status"] != "BOUNDED_EQUIVALENT":
        raise RuntimeError("Unrelated script changed the static projection")
    for name, old, new, expected in [("text", "A&amp;B", "AB", {"text", "content"}),
                                     ("label", 'label="a"', 'label="b"', {"content"}),
                                     ("data", "one", "two", {"jsonLd"})]:
        changed = snapshot(name, (source + data).replace(old, new))
        report = compare_pages(before, changed)
        if report["status"] != "NOT_EQUIVALENT" or set(report["changes"]["home.html"]) != expected:
            raise RuntimeError(report)
    (app / "extra.html").write_text(source)
    reject(compare_pages, before, snapshot("extra", source + data))


def check_browser():
    source = MODEL.read_bytes()
    reject(check_model, source + b"\naxiom bypass : False\n")
    check_model(source)
    check_observations()
    with tempfile.TemporaryDirectory() as tmp:
        check_projection(Path(tmp))
    print("Checked persistence theorems, browser trace controls and static HTML projections")
