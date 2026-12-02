import { describe, expect, it } from "vitest";

import { expandTabs, tokenizeHighlightedHtml, wrapTokenLines } from "./code-tokens";

describe("tokenizeHighlightedHtml", function () {
  it("reads nested scopes, entities, and line breaks", function () {
    const html =
      '<span class="hljs-keyword">const</span> a = <span class="hljs-string">&quot;x &amp; y&quot;</span>;\n<span class="hljs-title function_">run</span>(<span class="hljs-params"><span class="hljs-number">1</span></span>)';
    expect(tokenizeHighlightedHtml(html)).toEqual([
      [
        { scope: "keyword", text: "const" },
        { scope: "", text: " a = " },
        { scope: "string", text: '"x & y"' },
        { scope: "", text: ";" },
      ],
      [
        { scope: "title.function", text: "run" },
        { scope: "", text: "(" },
        { scope: "number", text: "1" },
        { scope: "", text: ")" },
      ],
    ]);
  });

  it("keeps a multi-line comment's scope on every line", function () {
    expect(tokenizeHighlightedHtml('<span class="hljs-comment">/* a\nb */</span>')).toEqual([
      [{ scope: "comment", text: "/* a" }],
      [{ scope: "comment", text: "b */" }],
    ]);
  });
});

describe("layout helpers", function () {
  it("expands tabs to the next stop", function () {
    expect(expandTabs("\ta\tb", 4)).toBe("    a   b");
  });

  it("wraps long lines and numbers only their first row", function () {
    const rows = wrapTokenLines([[{ scope: "string", text: "abcdefgh" }], []], 5);
    expect(rows).toEqual([
      { lineNumber: 1, tokens: [{ scope: "string", text: "abcde" }] },
      { lineNumber: undefined, tokens: [{ scope: "string", text: "fgh" }] },
      { lineNumber: 2, tokens: [] },
    ]);
  });
});
