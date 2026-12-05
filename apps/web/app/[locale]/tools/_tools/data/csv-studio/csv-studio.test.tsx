import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { WorkerRequestMessage } from "../shared/worker-protocol";

import { patternTimeoutMilliseconds } from "../shared/limits";
import { parseTableRequest } from "../shared/parse-table-request";
import { CsvStudio } from "./csv-studio";
import { csvStudioMessageKeys } from "./csv-studio-messages";

const messages = Object.fromEntries(
  csvStudioMessageKeys.map(function useKeyAsText(key) {
    return [key, key];
  }),
) as Record<(typeof csvStudioMessageKeys)[number], string>;

const terminatedWorkers: string[] = [];

class TableWorker extends EventTarget {
  readonly url: string;

  constructor(url: URL | string) {
    super();
    this.url = String(url);
  }

  postMessage({ id, request }: WorkerRequestMessage) {
    if (!this.url.includes("parse-table-worker")) return;
    const response = parseTableRequest(
      JSON.parse(request) as Parameters<typeof parseTableRequest>[0],
    );
    this.dispatchEvent(new MessageEvent("message", { data: { id, ok: true, response } }));
  }

  terminate() {
    terminatedWorkers.push(this.url);
  }
}

afterEach(function restoreGlobals() {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  terminatedWorkers.length = 0;
});

function waitFor(milliseconds: number) {
  act(function advanceTime() {
    vi.advanceTimersByTime(milliseconds);
  });
}

describe("CsvStudio", function () {
  it("stops a regular expression filter that backtracks and keeps the table usable", function () {
    vi.useFakeTimers();
    vi.stubGlobal("Worker", TableWorker);
    render(<CsvStudio locale="en" messages={messages} />);

    fireEvent.change(screen.getByPlaceholderText("Paste CSV or TSV"), {
      target: { value: `name\n${"a".repeat(40)}b\nBob` },
    });
    waitFor(300);
    expect(screen.getByText(/Showing 2 of 2 rows/)).toBeVisible();

    fireEvent.change(screen.getByLabelText("Match"), { target: { value: "regex" } });
    fireEvent.change(screen.getByLabelText("Value"), { target: { value: "(a+)+$" } });
    waitFor(200);
    expect(
      screen.queryByText("The search took too long and was stopped. Try a simpler pattern."),
    ).toBeNull();

    waitFor(patternTimeoutMilliseconds);
    expect(
      screen.getByText("The search took too long and was stopped. Try a simpler pattern."),
    ).toBeVisible();
    expect(
      terminatedWorkers.some(function isFilterWorker(url) {
        return url.includes("filter-rows-worker");
      }),
    ).toBe(true);
    expect(screen.getByText(/Showing 0 of 2 rows/)).toBeVisible();
  });
});
