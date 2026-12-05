import { describe, expect, it } from "vitest";

import {
  buildQueryString,
  buildUtmUrl,
  cleanUrl,
  decodePunycode,
  getGithubLinks,
  getUrlDetails,
  joinUrlAndQuery,
  parseGithubUrl,
  readUrl,
  toUnicodeHostname,
  trackingParameters,
} from "./url-tools";

describe("URL parsing", function () {
  it("breaks a URL into its parts with decoded values", function () {
    const details = getUrlDetails(
      new URL("https://ada:p%40ss@example.com:8443/docs/a%20b/?q=caf%C3%A9&tag=1&tag=2#sec%201"),
    );
    expect(details.username).toBe("ada");
    expect(details.password).toBe("p@ss");
    expect(details.port).toBe("8443");
    expect(details.segments).toEqual(["docs", "a b"]);
    expect(details.params).toEqual([
      ["q", "café"],
      ["tag", "1"],
      ["tag", "2"],
    ]);
    expect(details.hash).toBe("sec 1");
    expect(details.origin).toBe("https://example.com:8443");
  });

  it("assumes https for bare hostnames and decodes IDNs", function () {
    expect(readUrl("example.com/path")?.href).toBe("https://example.com/path");
    expect(readUrl("not a url")).toBeUndefined();
    expect(decodePunycode("mnchen-3ya")).toBe("münchen");
    expect(toUnicodeHostname(new URL("https://münchen.de").hostname)).toBe("münchen.de");
    expect(toUnicodeHostname("xn--wgv71a.jp")).toBe("日本.jp");
  });
});

describe("query strings", function () {
  const pairs = [
    ["q", "a b"],
    ["id", "1"],
    ["id", "2"],
  ] as const;

  it("writes arrays in each style", function () {
    expect(buildQueryString(pairs, "repeat")).toBe("q=a%20b&id=1&id=2");
    expect(buildQueryString(pairs, "brackets")).toBe("q=a%20b&id%5B%5D=1&id%5B%5D=2");
    expect(buildQueryString(pairs, "index")).toBe("q=a%20b&id%5B0%5D=1&id%5B1%5D=2");
    expect(buildQueryString(pairs, "comma", true)).toBe("q=a+b&id=1,2");
  });

  it("joins a base URL and keeps the fragment last", function () {
    expect(joinUrlAndQuery("https://x.test/a?b=1#top", "c=2")).toBe("https://x.test/a?b=1&c=2#top");
    expect(joinUrlAndQuery("", "c=2")).toBe("c=2");
  });
});

describe("UTM links and cleaning", function () {
  it("adds campaign parameters", function () {
    expect(
      buildUtmUrl("https://shop.test/?a=1", {
        source: "newsletter",
        medium: "email",
        campaign: "spring sale",
        term: "",
        content: "",
        id: "",
      }),
    ).toBe(
      "https://shop.test/?a=1&utm_source=newsletter&utm_medium=email&utm_campaign=spring+sale",
    );
  });

  it("removes tracking parameters and keeps the rest", function () {
    const result = cleanUrl(
      "https://shop.test/item?id=7&utm_source=x&UTM_Medium=y&fbclid=abc&_hsenc=1&custom_tag=2#reviews",
      [...trackingParameters, "custom_*"],
    );
    expect(result?.url).toBe("https://shop.test/item?id=7#reviews");
    expect(result?.removed).toEqual(["utm_source", "UTM_Medium", "fbclid", "_hsenc", "custom_tag"]);
    expect(cleanUrl("https://x.test/?gclid=1", trackingParameters)?.url).toBe("https://x.test/");
  });
});

describe("GitHub links", function () {
  it("reads repository, folder, file, raw, and SSH links", function () {
    expect(parseGithubUrl("https://github.com/vercel/next.js")).toEqual({
      kind: "repository",
      owner: "vercel",
      repo: "next.js",
      ref: "",
      path: "",
    });
    expect(parseGithubUrl("github.com/a/b/blob/main/src/index.ts")).toEqual({
      kind: "blob",
      owner: "a",
      repo: "b",
      ref: "main",
      path: "src/index.ts",
    });
    expect(
      parseGithubUrl("https://raw.githubusercontent.com/a/b/refs/heads/dev/README.md"),
    ).toMatchObject({
      ref: "dev",
      path: "README.md",
    });
    expect(parseGithubUrl("git@github.com:a/b.git")).toMatchObject({ owner: "a", repo: "b" });
    expect(parseGithubUrl("https://gitlab.com/a/b")).toBeUndefined();
  });

  it("produces download and clone links", function () {
    const links = getGithubLinks({
      kind: "blob",
      owner: "a",
      repo: "b",
      ref: "main",
      path: "src/x y.ts",
    });
    expect(links.raw).toBe("https://raw.githubusercontent.com/a/b/main/src/x%20y.ts");
    expect(links.zip).toBe("https://codeload.github.com/a/b/zip/main");
    expect(links.tree).toBe("https://github.com/a/b/tree/main/src");
    expect(links.cloneSsh).toBe("git@github.com:a/b.git");
    expect(
      getGithubLinks({ kind: "repository", owner: "a", repo: "b", ref: "", path: "" }).raw,
    ).toBe("");
  });
});
