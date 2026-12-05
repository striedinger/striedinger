import DOMPurify from "dompurify";

export interface PrintPageOptions {
  /** CSS `@page` margin, such as `20mm`. */
  margin: string;
  /** CSS `@page` size, such as `A4 portrait` or `297mm 210mm`. */
  size: string;
}

const contentSecurityPolicy =
  "default-src 'none'; img-src data: blob:; style-src 'unsafe-inline'; font-src data:";

const baseStylesheet = `
:root { color-scheme: light; }
html { font: 11pt/1.55 -apple-system, BlinkMacSystemFont, "Segoe UI", "Helvetica Neue", Arial, "Noto Sans", "PingFang SC", "Hiragino Sans", "Noto Sans CJK JP", "Microsoft YaHei", sans-serif; color: #111; background: #fff; }
body { margin: 0; overflow-wrap: break-word; }
h1, h2, h3, h4, h5, h6 { line-height: 1.25; margin: 1.2em 0 0.5em; break-after: avoid; }
h1 { font-size: 1.9em; } h2 { font-size: 1.5em; } h3 { font-size: 1.25em; }
p, ul, ol, table, pre, blockquote, figure { margin: 0 0 0.8em; }
img, svg { max-width: 100%; height: auto; }
table { border-collapse: collapse; width: 100%; break-inside: auto; }
th, td { border: 1px solid #c7c7cc; padding: 4px 8px; text-align: left; vertical-align: top; }
th { background: #f2f2f7; }
tr { break-inside: avoid; }
pre, code { font-family: ui-monospace, "SF Mono", Menlo, Consolas, monospace; font-size: 0.9em; }
pre { white-space: pre-wrap; background: #f5f5f7; padding: 10px 12px; border-radius: 6px; }
blockquote { border-left: 3px solid #c7c7cc; padding-left: 12px; color: #444; }
a { color: #0040dd; }
hr { border: 0; border-top: 1px solid #c7c7cc; }
@media screen { body { padding: 24px; } }
`;

/**
 * Cleans untrusted HTML: no scripts, event handlers, or forms, and images only from data: or
 * blob: URLs, so rendering it never reaches the network.
 */
export function sanitizeHtml(html: string) {
  const purifier = DOMPurify(window);
  purifier.addHook("afterSanitizeAttributes", function blockRemoteResources(node) {
    for (const attribute of ["src", "srcset", "poster"]) {
      const value = node.getAttribute(attribute);
      if (value !== null && !/^(?:data|blob):/i.test(value.trim())) {
        node.removeAttribute(attribute);
      }
    }
  });
  return purifier.sanitize(html, {
    FORBID_TAGS: [
      "form",
      "input",
      "button",
      "textarea",
      "select",
      "iframe",
      "object",
      "embed",
      "link",
      "meta",
      "base",
    ],
    FORCE_BODY: true,
  });
}

function escapeHtml(text: string) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/** Escapes plain text for an HTML document. */
export function escapeText(text: string) {
  return escapeHtml(text);
}

/**
 * A complete, self-contained HTML document for printing: already-sanitized body HTML, a clean
 * print stylesheet, `@page` size and margins, and a policy that blocks every network request.
 */
export function createPrintDocument(
  bodyHtml: string,
  options: PrintPageOptions & { extraCss?: string; language: string; title: string },
) {
  return `<!doctype html><html lang="${escapeHtml(options.language)}"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${contentSecurityPolicy}"><title>${escapeHtml(options.title)}</title><style>@page { size: ${options.size}; margin: ${options.margin}; }${baseStylesheet}${options.extraCss ?? ""}</style></head><body>${bodyHtml}</body></html>`;
}

/**
 * Prints a document from a hidden same-origin frame that cannot run scripts, which opens the
 * browser's print dialog where "Save as PDF" writes a PDF with selectable text in any script.
 */
export function printHtmlDocument(html: string) {
  return new Promise<void>(function printInFrame(resolve, reject) {
    const frame = document.createElement("iframe");
    frame.setAttribute("sandbox", "allow-same-origin allow-modals");
    frame.setAttribute("aria-hidden", "true");
    frame.tabIndex = -1;
    frame.style.cssText =
      "position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0;pointer-events:none";
    function removeFrame() {
      frame.remove();
    }
    frame.addEventListener("load", function printWhenLoaded() {
      const frameWindow = frame.contentWindow;
      if (!frameWindow) {
        frame.remove();
        reject(new Error("Printing is unavailable in this browser."));
        return;
      }
      window.setTimeout(function startPrinting() {
        try {
          frameWindow.addEventListener("afterprint", removeFrame, { once: true });
          window.setTimeout(removeFrame, 120_000);
          frameWindow.focus();
          frameWindow.print();
          resolve();
        } catch (error) {
          removeFrame();
          reject(error instanceof Error ? error : new Error("Printing failed."));
        }
      }, 150);
    });
    frame.srcdoc = html;
    document.body.append(frame);
  });
}
