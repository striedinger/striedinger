import type { TestingLibraryMatchers } from "@testing-library/jest-dom/matchers";

import "vitest";

declare module "vitest" {
  // oxlint-disable-next-line typescript/no-empty-object-type
  interface Matchers<R = unknown, T = unknown> extends TestingLibraryMatchers<R, T> {}
}
