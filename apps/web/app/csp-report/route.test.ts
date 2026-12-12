import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";

import type * as RouteModule from "./route";

import { isRecord } from "../../lib/values";

const { isRateLimited } = vi.hoisted(function createRateLimitMock() {
  return { isRateLimited: vi.fn<() => Promise<boolean>>() };
});

vi.mock("../../lib/rate-limit", function mockRateLimit() {
  return { isRateLimited };
});

let postReport: typeof RouteModule.POST;
let warn: MockInstance<typeof process.stderr.write>;

function sendReport(contentType: string, body: string) {
  return postReport(
    new NextRequest("https://striedinger.co/csp-report", {
      body,
      headers: { "content-type": contentType, "x-forwarded-for": "203.0.113.7" },
      method: "POST",
    }),
  );
}

function readLoggedViolations() {
  return warn.mock.calls.map(function parseLogLine(call: readonly unknown[]) {
    const report: unknown = JSON.parse(String(call[0]));
    if (!isRecord(report)) throw new TypeError("Expected report");
    return report;
  });
}

const legacyReport = JSON.stringify({
  "csp-report": {
    "blocked-uri": "https://cdn.example/library.js?token=secret",
    disposition: "report",
    "document-uri": "https://striedinger.co/og?url=https%3A%2F%2Fprivate.example",
    "effective-directive": "script-src-elem",
    "line-number": 12,
    "source-file": "https://striedinger.co/_next/static/chunks/page.js",
  },
});

describe("CSP report collector", function () {
  beforeEach(async function loadFreshRoute() {
    vi.resetModules();
    isRateLimited.mockResolvedValue(false);
    warn = vi.spyOn(process.stderr, "write").mockReturnValue(true);
    ({ POST: postReport } = await import("./route"));
  });

  afterEach(function restoreConsole() {
    vi.restoreAllMocks();
  });

  it("logs a report-uri violation without query strings", async function () {
    const response = await sendReport("application/csp-report", legacyReport);

    expect(response.status).toBe(204);
    expect(readLoggedViolations()).toEqual([
      {
        blocked: "https://cdn.example/library.js",
        directive: "script-src-elem",
        disposition: "report",
        document: "https://striedinger.co/og",
        event: "csp-violation",
        line: 12,
        sample: "",
        source: "https://striedinger.co/_next/static/chunks/page.js",
      },
    ]);
  });

  it("rejects an oversized streamed body that declares no length", async function () {
    const chunk = new TextEncoder().encode("x".repeat(16 * 1024));
    let sentChunks = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        sentChunks += 1;
        controller.enqueue(chunk);
      },
    });

    const response = await postReport(
      new NextRequest("https://striedinger.co/csp-report", {
        body,
        duplex: "half",
        headers: { "content-type": "application/csp-report" },
        method: "POST",
      }),
    );

    expect(response.status).toBe(413);
    expect(sentChunks).toBeLessThan(10);
    expect(warn).not.toHaveBeenCalled();
  });

  it("stops logging a client that sends too many reports", async function () {
    isRateLimited.mockResolvedValue(true);

    const response = await sendReport("application/csp-report", legacyReport);

    expect(response.status).toBe(204);
    expect(warn).not.toHaveBeenCalled();
  });
});
