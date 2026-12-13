from pathlib import Path
from time import monotonic
import tempfile

from browser_build import build, compile_web, dependencies, manifest, stage
from browser_home import browser_start, serve
from home_gate import CANDIDATE, ORIGINAL, ROOT, digest
from home_verdict import store


DIRECTORY = "app/[locale]/tools/_tools/design/aspect-ratio/"
PATH = "/tools/aspect-ratio"
PICK = ("New width", "New height")
OUTPUT = "Copy Scaled size"
ROUTINE = DIRECTORY + "aspect-ratio.ts"
SOURCE = "12b4c6c9e2dae0644e7697421b7a9c3392d2d799385ed20823ec5660ab3bd477"


def schedule():
    actions = [["scale", "8"]]
    for target in (1, 0):
        actions.append(["pick", target])
        for value in ("1", "0", "", "16", "9", "32767", "1280"):
            actions.append(["scale", value])
    for width, height in (("0", "1"), ("", "1080"), ("400", "300"), ("375", "812"), ("1920", "1080")):
        actions.extend([["Width", width], ["Height", height], ["scale", "8"], ["pick", 1],
                        ["scale", "101"], ["swap", None], ["pick", 0], ["scale", "1280"]])
    return actions


def change_rounding(raw):
    term = b"Math.round((width * ratio.height) / ratio.width)"
    if digest(raw) != SOURCE or raw.count(term) != 1:
        raise ValueError("Unreviewed scale function")
    return raw.replace(term, term.replace(b"Math.round", b"Math.floor"))


def mutated_build(root, log, home):
    start = monotonic()
    source = stage(root, CANDIDATE)
    web = root / "apps/web"
    path = web / ROUTINE
    raw = path.read_bytes()
    changed = change_rounding(raw)
    path.write_bytes(changed)
    compile_web(web, log, home)
    return {"revision": CANDIDATE, "source_listing_sha256": source, "build_seconds": monotonic() - start,
            "mutation": {"path": ROUTINE, "sha256": [digest(raw), digest(changed)]}, **manifest(web)}


def snapshot(page):
    page.evaluate("() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done(true))))")
    group = page.get_by_role("group", name="Scale to", exact=True)
    buttons = group.get_by_role("button").evaluate_all(
        'bs => bs.map(b => [b.innerText, b.getAttribute("aria-pressed")])')
    fields = page.get_by_role("spinbutton").evaluate_all(
        'xs => xs.map(x => [x.labels[0].innerText, x.value])')
    output = page.get_by_role("button", name=OUTPUT, exact=True)
    if output.count() and not output.is_visible():
        raise ValueError("Hidden scaled size")
    return {"buttons": buttons, "fields": fields,
            "result": output.inner_text().strip().splitlines() if output.count() else None}


def visit(browser, origin, folder):
    start = monotonic()
    context = browser.new_context(locale="en-US", timezone_id="UTC", service_workers="block",
                                  viewport={"width": 1400, "height": 950})
    errors = []

    def restrict(route):
        request = route.request
        if request.url.startswith(origin + "/") and request.method in ("GET", "HEAD"):
            route.continue_()
        else:
            errors.append(["blocked", request.method, request.resource_type])
            route.abort()

    try:
        context.route("**/*", restrict)
        page = context.new_page()
        page.on("pageerror", lambda error: errors.append([error.name, error.message]))
        page.set_default_timeout(10000)
        response = page.goto(origin + PATH, wait_until="networkidle", timeout=25000)
        if not response or response.status != 200 or page.locator("html").get_attribute("lang") != "en":
            raise ValueError("Missing English calculator")
        page.get_by_role("button", name=OUTPUT, exact=True).wait_for(state="visible")
        steps = [{"action": None, "observation": snapshot(page)}]
        for index, action in enumerate(schedule()):
            kind, value = action
            if kind in ("pick", "swap"):
                button = PICK[value] if kind == "pick" else "Swap"
                page.get_by_role("button", name=button, exact=True).click()
            else:
                if kind == "scale":
                    kind = steps[-1]["observation"]["fields"][2][0]
                    if kind not in PICK:
                        raise ValueError("Unknown target field")
                page.get_by_role("spinbutton", name=kind, exact=True).fill(value)
            steps.append({"action": action, "observation": snapshot(page)})
            if index == 0:
                page.get_by_role("button", name=OUTPUT, exact=True).screenshot(path=folder / "rounding.png")
        if page.url != origin + PATH or errors:
            raise ValueError(("Unexpected navigation, exception or request", errors))
        return {"path": PATH, "steps": steps, "seconds": monotonic() - start, "chromium": browser.version}
    finally:
        context.close()


def production(output):
    from playwright.sync_api import sync_playwright

    versions = dependencies()
    samples = []
    for label, ref in (("before", ORIGINAL), ("after", CANDIDATE), ("floor", CANDIDATE)):
        folder = output / label
        folder.mkdir()
        with tempfile.TemporaryDirectory(dir=ROOT / "target") as tmp, tempfile.TemporaryDirectory() as home:
            root = Path(tmp) / label
            log = folder / "build.log"
            info = mutated_build(root, log, home) if label == "floor" else build(root, ref, log, home)
            store(folder / "build.json", info)
            with serve(root / "apps/web", folder / "server.log", home) as origin, sync_playwright() as driver:
                browser = browser_start(driver)
                try:
                    trace = visit(browser, origin, folder)
                finally:
                    browser.close()
            store(folder / "trace.json", trace)
            samples.append((info, trace))
    return versions, samples
