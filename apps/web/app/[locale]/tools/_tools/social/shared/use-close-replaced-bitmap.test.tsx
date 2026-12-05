import { renderHook } from "@testing-library/react";
import { Activity, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import { useCloseReplacedBitmap } from "./use-close-replaced-bitmap";

let activityMode: "hidden" | "visible" = "visible";

function PageActivity({ children }: { children: ReactNode }) {
  return <Activity mode={activityMode}>{children}</Activity>;
}

function createBitmap() {
  return { close: vi.fn<() => void>() } as unknown as ImageBitmap & {
    close: ReturnType<typeof vi.fn>;
  };
}

describe("useCloseReplacedBitmap", function () {
  it("keeps the bitmap usable when the page is hidden and shown again", function () {
    activityMode = "visible";
    const bitmap = createBitmap();
    const { rerender } = renderHook(useCloseReplacedBitmap, {
      initialProps: bitmap as ImageBitmap | null,
      wrapper: PageActivity,
    });

    activityMode = "hidden";
    rerender(bitmap);
    activityMode = "visible";
    rerender(bitmap);

    expect(bitmap.close).not.toHaveBeenCalled();
  });

  it("closes a bitmap once another one replaces it", function () {
    activityMode = "visible";
    const first = createBitmap();
    const second = createBitmap();
    const { rerender } = renderHook(useCloseReplacedBitmap, {
      initialProps: first as ImageBitmap | null,
      wrapper: PageActivity,
    });

    rerender(second);
    rerender(null);

    expect(first.close).toHaveBeenCalledOnce();
    expect(second.close).toHaveBeenCalledOnce();
  });
});
