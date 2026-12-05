import { describe, expect, it } from "vitest";

import {
  buildPlaygroundDocument,
  buildStandaloneDocument,
  isPlaygroundConsoleMessage,
  playgroundContentSecurityPolicy,
} from "./playground-document";

const source = {
  html: "<p>Hi</p>",
  css: "p { color: red; } </style><script>alert(1)</script>",
  js: 'console.log("</script><b>x</b>");',
};

describe("buildPlaygroundDocument", function () {
  it("puts the strict policy before any code", function () {
    const document = buildPlaygroundDocument(source, "run-1");
    const policyIndex = document.indexOf(playgroundContentSecurityPolicy);
    expect(policyIndex).toBeGreaterThan(0);
    expect(policyIndex).toBeLessThan(document.indexOf("<script>"));
    expect(playgroundContentSecurityPolicy).toContain("default-src 'none'");
  });

  it("keeps code from closing its own script or style element", function () {
    const document = buildPlaygroundDocument(source, "run-1");
    expect(document).toContain(String.raw`console.log("<\/script><b>x</b>");`);
    expect(document).toContain(String.raw`<\/style><script>alert(1)</script></style>`);
    expect(buildStandaloneDocument(source)).not.toContain("playground-console");
  });
});

describe("isPlaygroundConsoleMessage", function () {
  it("accepts only well-formed messages from the current run", function () {
    const message = { type: "playground-console", channel: "run-2", level: "warn", args: ["a"] };
    expect(isPlaygroundConsoleMessage(message, "run-2")).toBe(true);
    expect(isPlaygroundConsoleMessage(message, "run-1")).toBe(false);
    expect(isPlaygroundConsoleMessage({ ...message, level: "trace" }, "run-2")).toBe(false);
    expect(isPlaygroundConsoleMessage({ ...message, args: [1] }, "run-2")).toBe(false);
  });
});
