from time import monotonic

LOCALES = ("en", "es", "de", "it", "fr", "pt", "zh", "ja")
OPTIONS = ["English", "Español", "Deutsch", "Italiano", "Français", "Português", "中文", "日本語"]


def visit(browser, origin, locale):
    start = monotonic()
    ctx = browser.new_context(locale="en-US", service_workers="block")
    blocked = []
    errors = []
    try:
        def restrict(route):
            if route.request.url.startswith(origin + "/"):
                route.continue_()
            else:
                blocked.append(route.request.resource_type)
                route.abort()

        ctx.route("**/*", restrict)
        page = ctx.new_page()
        page.set_default_timeout(15000)
        page.on("pageerror", lambda e: errors.append([e.name, e.message]))
        path = "/" if locale == "en" else "/" + locale
        response = page.goto(origin + path, wait_until="networkidle")
        if not response or response.status != 200 or page.url != origin + path:
            raise RuntimeError("Unexpected response for " + locale)
        view = page.evaluate("""() => ({
          lang: document.documentElement.lang,
          title: document.title,
          description: document.querySelector('meta[name=description]')?.content,
          heading: document.querySelector("h1")?.innerText,
          text: document.querySelector("main")?.innerText,
          links: Array.from(document.querySelectorAll('main a'), a => [
            a.getAttribute("href"), a.getAttribute("aria-label"), a.getAttribute("target")
          ]),
          scripts: Array.from(document.querySelectorAll('script[type="application/ld+json"]'), e => e.textContent)
        })""")
        trigger = page.locator('main button[aria-haspopup="listbox"]')
        view["label"] = trigger.get_attribute("aria-label")
        view["language"] = trigger.inner_text()
        view["cookies"] = [c["value"] for c in ctx.cookies(origin) if c["name"] == "locale"]
        trigger.click()
        options = page.get_by_role("option")
        options.nth(len(LOCALES) - 1).wait_for(state="visible")
        view["options"] = [text.strip() for text in options.all_inner_texts()]
        return {"locale": locale, "path": path, "view": view, "blocked": blocked, "errors": errors,
                "seconds": monotonic() - start}
    finally:
        ctx.close()
