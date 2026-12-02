"use client";

import type { Locale } from "@workspace/i18n";

type ToolDirectory = Readonly<Record<string, string>>;

const directoryPromises = new Map<Locale, Promise<ToolDirectory>>();

/**
 * The translated tool directory for the browser, downloaded once per language the first time
 * the app switcher is about to open.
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
  }
  return promise;
}
