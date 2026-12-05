"use client";

import type { Locale } from "@workspace/i18n";

type ToolDirectory = Readonly<Record<string, string>>;

const directoryPromises = new Map<Locale, Promise<ToolDirectory>>();

/**
 * The translated tool directory for the browser, downloaded once per language the first time
 * the app switcher is about to open. A failed download is forgotten so the next call retries.
 */
export function getToolDirectoryPromise(locale: Locale) {
  let promise = directoryPromises.get(locale);
  if (!promise) {
    promise = import("../../messages/tools/load-tool-directory").then(
      function loadDirectory(module) {
        return module.loadToolDirectory(locale);
      },
    );
    directoryPromises.set(locale, promise);
    promise.catch(function forgetFailedDownload() {
      directoryPromises.delete(locale);
    });
  }
  return promise;
}
