import argparse
from contextlib import contextmanager
import ipaddress
import json
from pathlib import Path
import shutil
import socket
import subprocess
import tempfile
from time import monotonic, sleep

from browser_build import (MODEL, MODES, NEXT, build, check_model, classify, compare_pages,
                           dependencies, environment, inventory, project)
from home_locales import LOCALES, visit
from home_gate import CANDIDATE, ORIGINAL, ROOT, digest


@contextmanager
def serve(web, log, home):
    addresses = socket.getaddrinfo("localhost", None, type=socket.SOCK_STREAM)
    if not addresses or not all(ipaddress.ip_address(entry[4][0]).is_loopback for entry in addresses):
        raise RuntimeError("Localhost must resolve only to loopback")
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    url = f"http://localhost:{port}"
    with log.open("x") as sink:
        proc = subprocess.Popen([*NEXT, "start", "--hostname", "localhost", "--port", str(port)],
                                env=environment(home), cwd=web, stdin=subprocess.DEVNULL,
                                stdout=sink, stderr=sink)
        try:
            until = monotonic() + 45
            while monotonic() < until:
                if proc.poll() is not None:
                    raise RuntimeError(f"Next exited during startup. See {log}")
                if "Ready in" in log.read_text():
                    break
                sleep(0.1)
            else:
                raise RuntimeError("Next startup timeout")
            yield url
            if proc.poll() is not None:
                raise RuntimeError("Next exited during replay")
        finally:
            proc.terminate()
            try:
                proc.wait(timeout=10)
            except subprocess.TimeoutExpired:
                proc.kill()
                proc.wait()


def browser_start(playwright):
    executable = shutil.which("chromium")
    if not executable:
        raise RuntimeError("The pinned regression runner requires Chromium")
    return playwright.chromium.launch(
        executable_path=executable, headless=True, env={"PATH": "/bin:/usr/bin", "TZ": "UTC"},
        args=["--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost"])


def observe(page, context, url):
    language = page.locator("html").get_attribute("lang")
    cookies = [c["value"] for c in context.cookies(url) if c["name"] == "locale"]
    return {"lang": language, "locale_cookies": cookies, "path": page.url.removeprefix(url),
            "heading": page.get_by_role("heading", level=1).first.inner_text()}


def selection(browser, url, mode, image):
    start = monotonic()
    responses = []
    actions = []
    errors = []
    blocked = []
    context = browser.new_context(locale="en-US", service_workers="block")
    try:
        page = context.new_page()
        page.set_default_timeout(15000)

        def restrict(route):
            request = route.request
            if not request.url.startswith(url + "/"):
                blocked.append(request.resource_type)
                route.abort()
            elif request.method == "POST" and "next-action" in request.headers:
                actions.append(request.url.removeprefix(url))
                if mode == "abort":
                    route.abort("failed")
                else:
                    route.continue_()
            else:
                route.continue_()

        def reply(response):
            if response.request.method == "POST" and "next-action" in response.request.headers:
                responses.append(response.status)

        context.route("**/*", restrict)
        page.on("response", reply)
        page.on("pageerror", lambda error: errors.append([error.name, error.message]))
        if mode != "native":
            page.add_init_script("delete window.cookieStore")
        page.add_init_script("""
            window.parityObservations = []
            window.addEventListener("error", () => { window.parityError = true })
            window.addEventListener("unhandledrejection", () => { window.parityError = true })
            for (const kind of ["pointerup", "click"]) {
              window.addEventListener(kind, event => {
                if (event.target.closest?.("[role=option]")) {
                  window.parityObservations.push([kind, document.documentElement.lang])
                }
              })
            }
        """)
        response = page.goto(url + "/?from=test#intro", wait_until="networkidle")
        if not response or response.status != 200:
            raise RuntimeError("Unexpected landing response")
        initial = observe(page, context, url)
        available = page.evaluate('"cookieStore" in window')
        page.get_by_role("button", name="Select language", exact=True).click()
        page.get_by_role("option", name="Español", exact=True).click()
        page.wait_for_function("""() => window.parityError ||
            (location.pathname === '/es' && document.documentElement.lang === 'es' &&
             document.querySelector('h1')?.innerText.includes('¡Hola!'))""")
        page.wait_for_load_state("networkidle")
        final = observe(page, context, url)
        picture = page.screenshot(path=image)
        return {"mode": mode, "initial": initial, "store": available, "actions": actions,
                "responses": responses, "errors": errors, "blocked": blocked, "final": final,
                "events": page.evaluate("window.parityObservations"), "seconds": monotonic() - start,
                "image": image.name, "image_sha256": digest(picture)}
    finally:
        context.close()


SCHEMA = "parity.browser-home.v1"


def run(output, locales=False):
    from playwright.sync_api import sync_playwright

    start = monotonic()
    report = {"schema_version": SCHEMA, "runtime": inventory(output), "tools": dependencies(),
              "proof": check_model(MODEL.read_bytes()), "builds": []}
    pages = []
    for revision, name in ((ORIGINAL, "before"), (CANDIDATE, "after")):
        with tempfile.TemporaryDirectory(dir=ROOT / "target") as folder, tempfile.TemporaryDirectory() as home:
            root = Path(folder) / name
            info = build(root, revision, output / f"{name}-build.log", home)
            web = root / "apps/web"
            pages.append(output / f"{name}.jsonl")
            info["projection"] = project(web, pages[-1])
            with serve(web, output / f"{name}-server.log", home) as url, sync_playwright() as driver:
                browser = browser_start(driver)
                try:
                    info["chromium"] = browser.version
                    info["runs"] = [selection(browser, url, mode, output / f"{name}-{mode}.png") for mode in MODES]
                    if locales:
                        info["locales"] = [visit(browser, url, locale) for locale in LOCALES]
                finally:
                    browser.close()
            report["builds"].append(info)
    report["prerender"] = compare_pages(*pages)
    report["observations"] = classify([b["runs"] for b in report["builds"]])
    report["seconds"] = monotonic() - start
    if report["observations"]["abort"]["final"] != "NOT_EQUIVALENT":
        raise RuntimeError("Failed to reproduce the observable language regression")
    report["status"] = report["observations"]["abort"]["final"]
    report["scope"] = "English home to Spanish via pointer click in Chromium on the two pinned Next builds"
    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Build and replay the trusted, pinned production pair on localhost")
    parser.add_argument("--output", type=Path, required=True, help="Fresh evidence directory outside apps/web")
    parser.add_argument("--locales", action="store_true", help="Also capture each localized homepage and open its picker")
    args = parser.parse_args()
    output = args.output.resolve()
    try:
        from playwright.sync_api import Error
    except ImportError as error:
        print(json.dumps({"schema_version": SCHEMA, "status": "INCONCLUSIVE", "diagnostic": str(error)}))
        raise SystemExit(2) from error
    try:
        if output.is_relative_to(ROOT / "apps/web"):
            raise ValueError("Evidence must be outside the compared tree")
        output.mkdir(parents=True)
        result = run(output, args.locales)
        (output / "browser.json").write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n")
    except (Error, OSError, ValueError, KeyError, RuntimeError, subprocess.SubprocessError) as error:
        print(json.dumps({"schema_version": SCHEMA, "status": "INCONCLUSIVE", "diagnostic": str(error)}))
        raise SystemExit(2) from error
    print(json.dumps({"status": result["status"], "scope": result["scope"], "observations": result["observations"],
                      "seconds": result["seconds"], "report": str(output / "browser.json")}, indent=2))
    raise SystemExit(1)
