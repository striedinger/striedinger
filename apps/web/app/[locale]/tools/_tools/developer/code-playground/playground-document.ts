export interface PlaygroundSource {
  css: string;
  html: string;
  js: string;
}

/** Blocks every network request and lets only the inline code and data URLs run. */
export const playgroundContentSecurityPolicy =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; form-action 'none'; base-uri 'none'";

const consoleLevels = ["log", "info", "warn", "error", "debug"] as const;

export type ConsoleLevel = (typeof consoleLevels)[number];

export interface PlaygroundConsoleMessage {
  args: string[];
  channel: string;
  level: ConsoleLevel;
  type: "playground-console";
}

function escapeClosingTag(code: string, tagName: "script" | "style") {
  return code.replaceAll(new RegExp(`</(${tagName})`, "gi"), "<\\/$1");
}

function createConsoleBridge(channel: string) {
  return `(function () {
  var channel = ${JSON.stringify(channel)};
  var limit = 2000;
  function describe(value, depth) {
    if (typeof value === "string") return value.length > limit ? value.slice(0, limit) + "…" : value;
    if (value instanceof Error) return (value.stack || value.name + ": " + value.message).slice(0, limit);
    if (typeof value === "function") return "ƒ " + (value.name || "anonymous") + "()";
    if (typeof value === "symbol" || typeof value === "bigint") return value.toString() + (typeof value === "bigint" ? "n" : "");
    if (value === undefined) return "undefined";
    if (typeof Node !== "undefined" && value instanceof Node) return (value.outerHTML || value.nodeName).slice(0, limit);
    try {
      var seen = new WeakSet();
      var text = JSON.stringify(value, function (key, item) {
        if (typeof item === "bigint") return item.toString() + "n";
        if (typeof item === "function") return "ƒ " + (item.name || "anonymous") + "()";
        if (item === undefined) return "undefined";
        if (item && typeof item === "object") {
          if (seen.has(item)) return "[Circular]";
          seen.add(item);
        }
        return item;
      }, 2);
      return text === undefined ? String(value) : text.length > limit ? text.slice(0, limit) + "…" : text;
    } catch (error) {
      return String(value);
    }
  }
  function send(level, values) {
    var args = [];
    for (var index = 0; index < values.length && index < 20; index += 1) args.push(describe(values[index], 0));
    parent.postMessage({ type: "playground-console", channel: channel, level: level, args: args }, "*");
  }
  ${JSON.stringify(consoleLevels)}.forEach(function (level) {
    var original = console[level];
    console[level] = function () {
      send(level, arguments);
      if (original) original.apply(console, arguments);
    };
  });
  window.addEventListener("error", function (event) {
    send("error", [event.error || event.message]);
  });
  window.addEventListener("unhandledrejection", function (event) {
    send("error", ["Unhandled rejection:", event.reason]);
  });
})();`;
}

/**
 * Builds the `srcdoc` for the sandboxed preview: a strict Content Security Policy, a console
 * bridge that reports to the parent through `postMessage`, then the user's code.
 */
export function buildPlaygroundDocument(source: PlaygroundSource, channel: string) {
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${playgroundContentSecurityPolicy}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<script>${createConsoleBridge(channel)}</script>
<style>${escapeClosingTag(source.css, "style")}</style>
</head>
<body>
${source.html}
<script>${escapeClosingTag(source.js, "script")}</script>
</body>
</html>`;
}

/** Builds a plain single-file page from the playground, without the preview's bridge. */
export function buildStandaloneDocument(source: PlaygroundSource) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Playground</title>
<style>
${escapeClosingTag(source.css, "style")}
</style>
</head>
<body>
${source.html}
<script>
${escapeClosingTag(source.js, "script")}
</script>
</body>
</html>
`;
}

/** Whether a message posted to the page is a console entry from the current preview run. */
export function isPlaygroundConsoleMessage(
  data: unknown,
  channel: string,
): data is PlaygroundConsoleMessage {
  if (typeof data !== "object" || data === null) return false;
  const message = data as Partial<PlaygroundConsoleMessage>;
  return (
    message.type === "playground-console" &&
    message.channel === channel &&
    message.level !== undefined &&
    consoleLevels.includes(message.level) &&
    Array.isArray(message.args) &&
    message.args.every(function isString(argument) {
      return typeof argument === "string";
    })
  );
}
