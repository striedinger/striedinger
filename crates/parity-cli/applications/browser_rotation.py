from pathlib import Path
import tempfile
from time import monotonic

from browser_build import compile_web, dependencies, manifest, stage
from browser_home import browser_start, serve
from home_gate import CANDIDATE, ORIGINAL, ROOT, digest
from home_verdict import store


PATH = "/tools/text-encoder"
DIRECTORY = "app/[locale]/tools/_tools/developer/text-encoder/"
PROVIDER = DIRECTORY + "rot-ciphers.ts"
PINS = ["ab54a7fd8539ae79fb79692e2bf1a4720d8b951ff03198fef534dda02835ccd2",
        "23549f4746ab29e95aff629b3a2b8da61c8d545ea340e80464678a09e8dc1901"]
CLAIM = "ROT13 and ROT47 are their own inverse: applying them again restores the text."


def repair(raw):
    pattern = b"/[a-z]/giu"
    if digest(raw) != PINS[1] or raw.count(pattern) != 1:
        raise ValueError("Unreviewed rotation provider")
    return raw.replace(pattern, b"/[A-Za-z]/gu")


def schedule(witness):
    if witness not in ("ſ", "K"):
        raise ValueError("Unknown fold witness")
    other = "ſ" if witness == "K" else "K"
    return [("rot13", value) for value in (witness, other, "Parity 123", "aKſz😀", "🐚😇")] + [
        ("rot47", "aKſz😀")]


def visit(browser, origin, folder, witness):
    start = monotonic()
    context = browser.new_context(locale="en-US", timezone_id="UTC", service_workers="block",
                                  viewport={"width": 1300, "height": 1150})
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
        page.set_default_timeout(14000)
        response = page.goto(origin + PATH, wait_until="networkidle", timeout=35000)
        if not response or response.status != 200 or page.locator("html").get_attribute("lang") != "en":
            raise ValueError("Missing English text encoder")
        scheme = page.get_by_role("combobox", name="Scheme", exact=True)
        source = page.get_by_role("textbox", name="Input", exact=True)
        output = page.get_by_role("textbox", name="Output", exact=True)
        swap = page.get_by_role("button", name="Swap", exact=True)
        steps = []
        for index, (mode, text) in enumerate(schedule(witness)):
            if scheme.input_value() != mode:
                scheme.select_option(label=mode.upper())
                page.get_by_text(CLAIM, exact=True).wait_for()
            for action in ("fill", "Swap"):
                if action == "fill":
                    source.fill(text)
                else:
                    text = steps[-1]["output"]
                    swap.click()
                page.wait_for_timeout(450)
                result = output.input_value()
                page.wait_for_timeout(150)
                if (not result or source.input_value() != text or output.input_value() != result
                        or scheme.input_value() != mode or not swap.is_enabled()):
                    raise ValueError("Unexpected control or unsettled text")
                steps.append({"action": action, "scheme": mode, "input": text, "output": result})
                if index == 0:
                    page.screenshot(path=folder / (action + ".png"))
        if page.url != origin + PATH or errors:
            raise ValueError(("Unexpected navigation, exception or request", errors))
        return {"path": PATH, "steps": steps, "seconds": monotonic() - start, "chromium": browser.version}
    finally:
        context.close()


def production(output, witness):
    from playwright.sync_api import sync_playwright

    versions = dependencies()
    samples = []
    for label, ref in (("before", ORIGINAL), ("after", CANDIDATE), ("repair", CANDIDATE)):
        folder = output / label
        folder.mkdir()
        with tempfile.TemporaryDirectory(dir=ROOT / "target") as tmp, tempfile.TemporaryDirectory() as home:
            root = Path(tmp) / label
            start = monotonic()
            source = stage(root, ref)
            web = root / "apps/web"
            provider = web / PROVIDER
            raw = provider.read_bytes()
            if digest(raw) != PINS[int(ref == CANDIDATE)]:
                raise ValueError("Unexpected rotation input")
            if label == "repair":
                provider.write_bytes(repair(raw))
            compile_web(web, folder / "build.log", home)
            info = {"revision": ref, "source_listing_sha256": source, "build_seconds": monotonic() - start,
                    "provider_sha256": digest(provider.read_bytes()), **manifest(web)}
            store(folder / "build.json", info)
            with serve(web, folder / "server.log", home) as origin, sync_playwright() as driver:
                browser = browser_start(driver)
                try:
                    trace = visit(browser, origin, folder, witness)
                finally:
                    browser.close()
            store(folder / "trace.json", trace)
            samples.append((info, trace))
    return versions, samples
