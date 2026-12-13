from pathlib import Path
import tempfile
from time import monotonic

from browser_build import build, dependencies, project
from browser_home import browser_start, serve
from home_gate import ORIGINAL, CANDIDATE, ROOT
from home_verdict import store


PAGES = {
    "aspect-ratio": 2, "base64": 3, "css-units": 4, "date-calculator": 5,
    "dpi-calculator": 3, "loan-calculator": 2, "number-converter": 3,
    "price-calculator": 3, "time-calculator": 3, "tip-calculator": 2,
}
MODES = ("pointer", "Enter", "Space")
OBSERVE = """buttons => buttons.map(b => ({
    name: b.innerText, pressed: b.getAttribute("aria-pressed"),
    focused: b === document.activeElement, disabled: b.matches(":disabled"),
    tag: b.tagName, type: b.type
}))"""


def tour(size):
    pending = [list(reversed(range(size))) for _ in range(size)]
    stack = [0]
    path = []
    while stack:
        edges = pending[stack[-1]]
        if edges:
            stack.append(edges.pop())
        else:
            path.append(stack.pop())
    return list(reversed(path))[1:]


def observe(page, group):
    page.evaluate("() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done(true))))")
    groups = page.get_by_role("group")
    return {
        "buttons": group.get_by_role("button").evaluate_all(OBSERVE),
        "groups": [g.aria_snapshot() for g in groups.all()],
        "forms": page.evaluate("Array.from(document.forms, f => Array.from(f.elements, e => [e.localName, e.name]))"),
    }


def visit(browser, origin, slug):
    start = monotonic()
    size = PAGES[slug]
    context = browser.new_context(locale="en-US", timezone_id="UTC", service_workers="block",
                                  viewport={"width": 1400, "height": 950})
    page = context.new_page()
    page.set_default_timeout(10000)
    errors = []
    path = "/tools/" + slug

    def restrict(route):
        request = route.request
        if request.url.startswith(origin + "/") and request.method in ("GET", "HEAD"):
            route.continue_()
        else:
            errors.append(["blocked", request.method, request.resource_type])
            route.abort()

    context.route("**/*", restrict)
    page.on("pageerror", lambda e: errors.append([e.name, e.message]))
    try:
        reply = page.goto(origin + path, wait_until="networkidle", timeout=25000)
        if not reply or reply.status != 200 or page.locator("html").get_attribute("lang") != "en":
            raise ValueError("Unexpected page response " + slug)
        group = page.get_by_role("group").first
        group.wait_for(state="visible")
        tag = group.evaluate("e=>[e.tagName,e.getAttribute('role'),e.getAttribute('aria-label')]")
        steps = [{"action": None, "observation": observe(page, group)}]
        for mode in MODES:
            for target in tour(size):
                button = group.get_by_role("button").nth(target)
                if mode == "pointer":
                    button.click()
                else:
                    button.focus()
                    button.press(mode)
                steps.append({"action": [mode, target], "observation": observe(page, group)})
        if page.url != origin + path or errors:
            raise ValueError(("Unexpected navigation, exception or request", slug, errors))
        return {"slug": slug, "path": path, "tag": tag, "steps": steps, "seconds": monotonic() - start}
    finally:
        context.close()


def production(output):
    from playwright.sync_api import sync_playwright

    versions = dependencies()
    builds = []
    for revision, label in ((ORIGINAL, "before"), (CANDIDATE, "after")):
        folder = output / label
        folder.mkdir()
        with tempfile.TemporaryDirectory(dir=ROOT / "target") as tmp, tempfile.TemporaryDirectory() as home:
            root = Path(tmp) / label
            meta = build(root, revision, folder / "build.log", home)
            web = root / "apps/web"
            meta["projection"] = project(web, folder / "static.jsonl")
            with serve(web, folder / "server.log", home) as origin, sync_playwright() as driver:
                browser = browser_start(driver)
                try:
                    meta["chromium"] = browser.version
                    traces = []
                    for slug in PAGES:
                        trace = visit(browser, origin, slug)
                        store(folder / (slug + ".json"), trace)
                        traces.append(trace)
                finally:
                    browser.close()
            store(folder / "build.json", meta)
            builds.append({"build": meta, "traces": traces})
    return versions, builds
