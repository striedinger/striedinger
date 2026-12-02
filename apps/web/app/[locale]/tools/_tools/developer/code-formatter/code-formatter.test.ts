import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

import type { FormatCodeRequest } from "./format-code";

import { buildInClause, splitInClauseValues } from "./build-in-clause";
import { formatCode } from "./format-code";
import { minifyCss } from "./minify-css";
import { minifyHtml } from "./minify-html";
import { minifyJavaScript } from "./minify-javascript";
import { minifySql } from "./minify-sql";
import { formatXml, minifyXml, XmlFormatError } from "./xml-format";

function request(overrides: Partial<FormatCodeRequest>): FormatCodeRequest {
  return {
    action: "beautify",
    indent: "2",
    keywordCase: "upper",
    language: "json",
    sqlDialect: "sql",
    text: "",
    ...overrides,
  };
}

async function formatted(overrides: Partial<FormatCodeRequest>) {
  const result = await formatCode(request(overrides));
  if (result.status !== "ok") throw new Error(result.detail);
  return result.output;
}

async function formatError(overrides: Partial<FormatCodeRequest>) {
  const result = await formatCode(request(overrides));
  if (result.status !== "error") throw new Error("Expected an error");
  return result;
}

function readXmlError(text: string) {
  try {
    formatXml(text, "  ");
  } catch (error) {
    if (error instanceof XmlFormatError)
      return [error.kind, error.tagName, error.line, error.column];
  }
  return null;
}

describe("minifyCss", () => {
  it("removes comments and spaces but keeps strings, notices, and calc spacing", () => {
    const css = `/*! license */
/* note */
.a > .b ,  .c:hover {
  color : red ;
  content: "a  /* b */  c";
  width: calc(100% - 2 * 1rem);
  margin: 0 auto !important;
}
@media screen and (min-width: 600px) { .d { top: 0; } }`;
    expect(minifyCss(css)).toBe(
      '/*! license */.a>.b,.c:hover{color:red;content:"a  /* b */  c";width:calc(100% - 2 * 1rem);margin:0 auto!important}@media screen and (min-width: 600px){.d{top:0}}',
    );
  });

  it("keeps descendant pseudo-class selectors intact", () => {
    expect(minifyCss("div :first-child { color: red }")).toBe("div :first-child{color:red}");
    expect(minifyCss("@media print { div :first-child { color : red } }")).toBe(
      "@media print{div :first-child{color:red}}",
    );
  });
});

describe("minifyHtml", () => {
  it("collapses whitespace, drops comments, and keeps preformatted content", () => {
    const html = `<!DOCTYPE html>
<html>
  <body>
    <!-- remove me -->
    <p class = "lead"  id="x">
      Hello   <b>bold</b> <i>world</i>
    </p>
    <pre>  keep
   this  </pre>
    <style> .a { color : red ; } </style>
    <script>if (a  <  b) { run(); }</script>
  </body>
</html>`;
    expect(minifyHtml(html)).toBe(
      '<!DOCTYPE html><html><body><p class="lead" id="x">Hello <b>bold</b> <i>world</i></p><pre>  keep\n   this  </pre><style>.a{color:red}</style><script>if (a  <  b) { run(); }</script></body></html>',
    );
  });
});

describe("minifyJavaScript", () => {
  it("removes comments and spacing while keeping strings, templates, and regular expressions", () => {
    const source = `// comment
const total = a + +b; /* inline */
const pattern = /\\/\\/ not a comment/g;
const label = \`Total: \${ total  +  1 } // kept\`;
const text = "a  //  b";

function add ( x , y ) {
  return x / y;
}`;
    expect(minifyJavaScript(source)).toBe(
      'const total=a+ +b;\nconst pattern=/\\/\\/ not a comment/g;\nconst label=`Total: ${total+1} // kept`;\nconst text="a  //  b";\nfunction add(x,y){\nreturn x/y;\n}',
    );
  });

  it("produces code that behaves the same", () => {
    const source = `const values = [1, 2, 3]
const doubled = values.map((value) => value * 2) // double
const result = \`\${doubled.join("-")}\`
result`;
    expect(runInNewContext(minifyJavaScript(source))).toBe(runInNewContext(source));
  });
});

describe("minifySql", () => {
  it("puts a query on one line without comments, keeping strings", () => {
    const sql = `SELECT id ,  name -- the name
FROM users /* all */
WHERE name = 'O''Brien  -- x' AND id IN ( 1 , 2 )`;
    expect(minifySql(sql)).toBe(
      "SELECT id, name FROM users WHERE name = 'O''Brien  -- x' AND id IN (1, 2)",
    );
  });
});

describe("XML", () => {
  it("indents elements and keeps text-only elements on one line", () => {
    expect(formatXml('<?xml version="1.0"?><a><b x = "1">hi</b><c/><d></d></a>', "  ")).toBe(
      '<?xml version="1.0"?>\n<a>\n  <b x="1">hi</b>\n  <c/>\n  <d></d>\n</a>',
    );
  });

  it("minifies by dropping comments and whitespace between tags", () => {
    expect(minifyXml("<a>\n  <!-- c -->\n  <b> text </b>\n</a>")).toBe("<a><b> text </b></a>");
  });

  it("reports where the document is malformed", () => {
    expect(readXmlError("<a>\n  <b></c>\n</a>")).toStrictEqual(["mismatched-tag", "b", 2, 6]);
    expect(readXmlError("<a>\n<b>")).toStrictEqual(["unclosed-tag", "b", 2, 1]);
    expect(readXmlError("</a>")).toStrictEqual(["unexpected-close", "a", 1, 1]);
  });
});

describe("buildInClause", () => {
  it("quotes text, leaves numbers bare, and removes duplicates", () => {
    expect(splitInClauseValues("a\n 'b' ,c;;\n")).toStrictEqual(["a", "b", "c"]);
    const options = { column: "", chunkSize: 0, dedupe: true, quoting: "auto" } as const;
    expect(buildInClause("1\n2\n2", options).sql).toBe("IN (1, 2)");
    expect(buildInClause("O'Brien\nSmith", options).sql).toBe("IN ('O''Brien', 'Smith')");
  });

  it("splits long lists into chunks joined with OR", () => {
    expect(
      buildInClause("a,b,c", { column: "name", chunkSize: 2, dedupe: false, quoting: "double" }),
    ).toStrictEqual({ count: 3, sql: '(name IN ("a", "b")\n  OR name IN ("c"))' });
  });
});

describe("formatCode", () => {
  it("formats and minifies JSON", async () => {
    await expect(formatted({ text: '{"a":[1,2]}' })).resolves.toBe(
      '{\n  "a": [\n    1,\n    2\n  ]\n}',
    );
    await expect(formatted({ action: "minify", text: '{ "a" : 1 }' })).resolves.toBe('{"a":1}');
  });

  it("locates JSON errors", async () => {
    const error = await formatError({ text: '{\n  "a": 1,\n}' });
    expect(error.line).toBe(3);
  });

  it("formats YAML and reports YAML errors with their line", async () => {
    await expect(formatted({ language: "yaml", text: "a:   1\nb: [x,   y]" })).resolves.toBe(
      "a: 1\nb: [ x, y ]",
    );
    await expect(
      formatted({ action: "minify", language: "yaml", text: "a: 1\nb:\n  - x\n  - y" }),
    ).resolves.toBe("{ a: 1, b: [ x, y ] }");
    const error = await formatError({ language: "yaml", text: "a: 1\nb: c: d" });
    expect(error.line).toBe(2);
  });

  it("formats SQL with the chosen keyword case", async () => {
    await expect(
      formatted({ language: "sql", keywordCase: "upper", text: "select a, b from t where a = 1" }),
    ).resolves.toBe("SELECT\n  a,\n  b\nFROM\n  t\nWHERE\n  a = 1");
  });

  it("beautifies JavaScript, CSS, and HTML", async () => {
    await expect(
      formatted({ language: "javascript", indent: "4", text: "function f(){return 1}" }),
    ).resolves.toBe("function f() {\n    return 1\n}");
    await expect(formatted({ language: "css", text: ".a{color:red}" })).resolves.toBe(
      ".a {\n  color: red\n}",
    );
    await expect(formatted({ language: "html", text: "<div><p>Hi</p></div>" })).resolves.toBe(
      "<div>\n  <p>Hi</p>\n</div>",
    );
  });

  it("returns XML errors with their kind", async () => {
    const error = await formatError({ language: "xml", text: "<a><b></a>" });
    expect(error.xmlError).toStrictEqual({ kind: "mismatched-tag", tagName: "b" });
  });
});
