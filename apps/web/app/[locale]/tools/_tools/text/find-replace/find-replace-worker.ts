import type { FindReplaceRequest } from "./search-text";

import { runFindReplace } from "./search-text";

self.addEventListener(
  "message",
  function findAndReplace(event: { readonly data: FindReplaceRequest }) {
    self.postMessage(runFindReplace(event.data), []);
  },
);

declare const self: Pick<Worker, "postMessage" | "addEventListener" | "removeEventListener">;
