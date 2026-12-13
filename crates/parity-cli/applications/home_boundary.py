import shutil
import subprocess
from time import monotonic

from browser_home import browser_start
from home_gate import HERE, digest


def mount(browser, bundle):
    context = browser.new_context(service_workers="block", offline=True)
    try:
        context.route("**/*", lambda route: route.abort())
        page = context.new_page()
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.set_default_timeout(10000)
        page.set_content('<div id="root"></div>')
        page.evaluate('window.process = {env: {NODE_ENV: "production"}}')
        page.add_script_tag(path=bundle)
        page.wait_for_function("() => window.observations?.length > 0")
        page.get_by_role("button", name="Try again", exact=True).click()
        page.evaluate("() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r())))")
        return {"events": page.evaluate("window.observations"), "errors": errors,
                "alert": page.get_by_role("alert").inner_text(),
                "home": page.get_by_role("link", name="Return home", exact=True).get_attribute("href")}
    finally:
        context.close()


def boundary(folder):
    from playwright.sync_api import sync_playwright

    start = monotonic()
    driver = (HERE / "boundary.mjs.fixture").read_bytes()
    sides = []
    bun = shutil.which("bun")
    if not bun:
        raise FileNotFoundError("Bun required to bundle the reviewed Chromium fixture")
    with sync_playwright() as playwright:
        browser = browser_start(playwright)
        try:
            for index in ("0", "1"):
                root = folder / index
                (root / "boundary.mjs").write_bytes(driver)
                bundle = root / "bundle.js"
                subprocess.run([bun, "build", "./boundary.mjs", "--target=browser", "--format=iife",
                                "--define", 'process.env.NODE_ENV="production"', "--outfile=bundle.js"],
                               cwd=root, env={"HOME": str(folder), "BUN_CONFIG_NO_INSTALL": "1"},
                               check=True, stdout=subprocess.PIPE, timeout=45)
                sides.append({"bundle_sha256": digest(bundle.read_bytes()),
                              "observations": [mount(browser, bundle) for _ in range(3)]})
        finally:
            browser.close()
    return {"driver_sha256": digest(driver), "sides": sides, "seconds": monotonic() - start,
            "chromium": browser.version, "bun": subprocess.check_output([bun, "--version"], timeout=10).decode().strip(),
            "scope": "Three isolated production React mounts per side. Pinned error export, fixed English params, "
                     "a fresh error with digest demo and a retry callback. No App Router or navigation."}
