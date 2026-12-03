import { describe, expect, it } from "vitest";

import { createKeyValueRow } from "../web-shared/key-value-row";
import { quoteBash } from "../web-shared/quote-bash";
import { generateCode, quoteWindows, toPythonLiteral } from "./code-generators";
import { parseCurlCommand, splitShellWords } from "./parse-curl";
import { appendQuery, createEmptyDraft, resolveRequest, type RequestDraft } from "./request-model";
import { readLimitedBody } from "./send-request";

function pairs(rows: RequestDraft["headers"]) {
  return rows
    .filter(function hasKey(row) {
      return row.key !== "";
    })
    .map(function toPair(row) {
      return [row.key, row.value];
    });
}

describe("splitShellWords", function () {
  it("handles quotes, escapes, and line continuations", function () {
    expect(splitShellWords(`curl 'a b' "c \\"d\\"" e\\ f \\\n  $'g\\nh'`)).toEqual([
      "curl",
      "a b",
      'c "d"',
      "e f",
      "g\nh",
    ]);
    const windowsCommand = `${String.raw`curl ^"https://x.test/?a=1^&b=2^" ^`}\n${String.raw`  -H ^"A: ^\^"b^\^"^"`}`;
    expect(splitShellWords(windowsCommand)).toEqual([
      "curl",
      "https://x.test/?a=1&b=2",
      "-H",
      'A: "b"',
    ]);
  });

  it("rejects unclosed quotes", function () {
    expect(function splitBroken() {
      return splitShellWords("curl 'oops");
    }).toThrow("Unclosed quote");
  });
});

describe("parseCurlCommand", function () {
  it("reads method, headers, query, and a JSON body", function () {
    const draft = parseCurlCommand(
      `curl -X PUT 'https://api.example.com/items/1?verbose=true' \\\n  -H 'Content-Type: application/json' -H "X-Trace: 42" \\\n  --data-raw '{"name":"Ada"}'`,
    );
    expect(draft.method).toBe("PUT");
    expect(draft.url).toBe("https://api.example.com/items/1");
    expect(pairs(draft.params)).toEqual([["verbose", "true"]]);
    expect(pairs(draft.headers)).toEqual([["X-Trace", "42"]]);
    expect(draft.bodyType).toBe("json");
    expect(JSON.parse(draft.body)).toEqual({ name: "Ada" });
  });

  it("defaults to POST with form data and reads credentials", function () {
    const draft = parseCurlCommand(
      "curl https://example.com/login -d user=ada -d 'pass=a b' -u ada:secret",
    );
    expect(draft.method).toBe("POST");
    expect(draft.bodyType).toBe("form");
    expect(pairs(draft.formFields)).toEqual([
      ["user", "ada"],
      ["pass", "a b"],
    ]);
    expect(draft.authType).toBe("basic");
    expect([draft.username, draft.password]).toEqual(["ada", "secret"]);
  });

  it("reads --json, -F, -G, and attached option values", function () {
    const json = parseCurlCommand(`curl --json '{"a":1}' example.com`);
    expect(json.method).toBe("POST");
    expect(json.bodyType).toBe("json");
    expect(json.url).toBe("http://example.com");
    expect(pairs(json.headers)).toEqual([["Accept", "application/json"]]);

    const multipart = parseCurlCommand(
      "curl -XPATCH -F name=Ada -F 'bio=Hello there' https://x.test",
    );
    expect(multipart.method).toBe("PATCH");
    expect(multipart.bodyType).toBe("multipart");
    expect(pairs(multipart.formFields)).toEqual([
      ["name", "Ada"],
      ["bio", "Hello there"],
    ]);

    const get = parseCurlCommand("curl -G https://x.test/search --data-urlencode 'q=a&b' -sSL");
    expect(get.method).toBe("GET");
    expect(get.bodyType).toBe("none");
    expect(pairs(get.params)).toEqual([["q", "a&b"]]);
  });

  it("keeps non-form data as a raw body", function () {
    const draft = parseCurlCommand(
      "curl https://x.test -H 'Content-Type: text/plain' --data-binary 'hello world'",
    );
    expect(draft.bodyType).toBe("raw");
    expect(draft.body).toBe("hello world");
  });

  it("fails without a URL", function () {
    expect(function parseEmpty() {
      return parseCurlCommand("curl -H 'A: b'");
    }).toThrow("No URL found");
  });
});

describe("resolveRequest", function () {
  it("appends parameters and the implied content type", function () {
    const draft: RequestDraft = {
      ...createEmptyDraft(),
      method: "post",
      url: "https://x.test/a?b=1#top",
      params: [createKeyValueRow("q", "a b"), createKeyValueRow("off", "1", false)],
      headers: [],
      bodyType: "json",
      body: '{"ok":true}',
      authType: "bearer",
      token: "abc",
    };
    const request = resolveRequest(draft);
    expect(request.method).toBe("POST");
    expect(request.url).toBe("https://x.test/a?b=1&q=a%20b#top");
    expect(request.headers).toEqual([["Content-Type", "application/json"]]);
    expect(request.auth).toEqual({ type: "bearer", token: "abc" });
    expect(appendQuery("https://x.test", [])).toBe("https://x.test");
  });
});

describe("code generators", function () {
  const request = resolveRequest({
    ...createEmptyDraft(),
    method: "POST",
    url: "https://api.example.com/users",
    headers: [createKeyValueRow("X-Note", "it's")],
    bodyType: "json",
    body: '{"name":"Ada","admin":false,"tags":null}',
    authType: "basic",
    username: "ada",
    password: "pw",
  });

  it("quotes words for bash and cmd", function () {
    expect(quoteBash("https://x.test/a")).toBe("https://x.test/a");
    expect(quoteBash("it's")).toBe(String.raw`'it'\''s'`);
    expect(quoteWindows('a "b" & c')).toBe(String.raw`^"a ^\^"b^\^" ^& c^"`);
  });

  it("writes a cURL command that parses back to the same request", function () {
    const command = generateCode(request, "curl");
    expect(command).toContain("-u ada:pw");
    const draft = parseCurlCommand(command);
    expect(draft.method).toBe("POST");
    expect(draft.url).toBe("https://api.example.com/users");
    expect(pairs(draft.headers)).toEqual([["X-Note", "it's"]]);
    expect(JSON.parse(draft.body)).toEqual({ name: "Ada", admin: false, tags: null });
    expect([draft.username, draft.password]).toEqual(["ada", "pw"]);
  });

  it("writes Python literals and passes credentials natively", function () {
    expect(toPythonLiteral({ a: [true, null, 1] })).toBe(
      '{\n    "a": [\n        True,\n        None,\n        1,\n    ],\n}',
    );
    const python = generateCode(request, "python");
    expect(python).toContain('"admin": False');
    expect(python).toContain('auth=("ada", "pw")');
    expect(python).toContain("json=payload");
  });

  it("adds the Authorization header for clients without a credential option", function () {
    for (const target of ["fetch", "axios", "node"] as const) {
      expect(generateCode(request, target)).toContain('"Authorization": "Basic YWRhOnB3"');
    }
    expect(generateCode(request, "go")).toContain('req.SetBasicAuth("ada", "pw")');
    expect(generateCode(request, "php")).toContain("CURLOPT_USERPWD => 'ada:pw'");
    expect(generateCode(request, "httpie")).toContain("--auth ada:pw");
  });

  it("writes multipart fields for each client", function () {
    const multipart = resolveRequest({
      ...createEmptyDraft(),
      method: "POST",
      url: "http://x.test/upload",
      headers: [],
      bodyType: "multipart",
      formFields: [createKeyValueRow("title", "Hello")],
    });
    expect(generateCode(multipart, "curl")).toContain("--form-string title=Hello");
    expect(generateCode(multipart, "fetch")).toContain('formData.append("title", "Hello");');
    expect(generateCode(multipart, "go")).toContain('writer.WriteField("title", "Hello")');
    expect(generateCode(multipart, "node")).toContain('import { request } from "node:http";');
    expect(generateCode(multipart, "python")).toContain('("title", (None, "Hello"))');
  });
});

describe("readLimitedBody", function () {
  it("stops reading a response past the size limit", async function () {
    const response = new Response(new Uint8Array(10_000), {
      headers: { "content-type": "text/plain" },
    });
    const limited = await readLimitedBody(response, 4_096);
    expect(limited.truncated).toBe(true);
    expect(limited.blob.size).toBe(4_096);
    const small = await readLimitedBody(new Response("hello"), 4_096);
    expect(small.truncated).toBe(false);
    expect(await small.blob.text()).toBe("hello");
  });
});
