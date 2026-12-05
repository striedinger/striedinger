import { act, renderHook } from "@testing-library/react";
import { Activity, type ReactNode } from "react";
import { describe, expect, it } from "vitest";

import { useBatchRun } from "./use-batch-run";

interface BatchItem {
  id: string;
}

let activityMode: "hidden" | "visible" = "visible";

function PageActivity({ children }: { children: ReactNode }) {
  return <Activity mode={activityMode}>{children}</Activity>;
}

function useImageBatchRun() {
  return useBatchRun<BatchItem, string>();
}

function neverFinish() {
  const { promise } = Promise.withResolvers<string>();
  return promise;
}

describe("useBatchRun", function () {
  it("is not stuck running when the page is hidden mid-run and shown again", async function () {
    activityMode = "visible";
    const { rerender, result } = renderHook(useImageBatchRun, { wrapper: PageActivity });
    await act(async function startRun() {
      void result.current.run([{ id: "photo" }], neverFinish, String);
      await Promise.resolve();
    });
    expect(result.current.isRunning).toBe(true);

    activityMode = "hidden";
    await act(async function hidePage() {
      rerender();
      await Promise.resolve();
    });
    activityMode = "visible";
    await act(async function showPage() {
      rerender();
      await Promise.resolve();
    });

    expect(result.current.isRunning).toBe(false);
  });
});
