import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

const restoreRealTimers = vi.useRealTimers.bind(vi);

/**
 * Switches back to real timers after letting jsdom finish its pending frame. jsdom drives
 * animation frames and focus fixups from one shared interval that it creates on demand. If
 * that interval starts while fake timers are installed, it is a fake interval that never
 * fires once real timers return, and jsdom keeps reusing it, so no later
 * `requestAnimationFrame` callback ever runs. Advancing one frame first lets jsdom run its
 * pending work and clear the interval while it is idle.
 */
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
