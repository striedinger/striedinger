import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

const restoreRealTimers = vi.useRealTimers.bind(vi);

function useRealTimersAfterPendingFrame() {
  if (vi.isFakeTimers()) vi.advanceTimersToNextFrame();
  return restoreRealTimers();
}

vi.useRealTimers = useRealTimersAfterPendingFrame;

vi.resetModules();

afterEach(function cleanUpRenderedTreeAndTimers() {
  cleanup();
  if (vi.isFakeTimers()) vi.useRealTimers();
});
