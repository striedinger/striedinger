"use client";
import type { Locale } from "@workspace/i18n";

import type * as LoadToolDirectoryModule from "../../messages/tools/load-tool-directory";

type ToolDirectory = Readonly<Record<string, string>>;

const directoryPromises = new Map<Locale, Promise<ToolDirectory>>();

export function getToolDirectoryPromise(locale: Locale) {
  let promise = directoryPromises.get(locale);
  if (!promise) {
    promise = import("../../messages/tools/load-tool-directory").then(function loadDirectory<
      ModuleType extends typeof LoadToolDirectoryModule,
    >(module: Readonly<ModuleType>) {
      return module.loadToolDirectory(locale);
    });
    directoryPromises.set(locale, promise);
    promise.catch(function forgetFailedDownload() {
      directoryPromises.delete(locale);
    });
  }
  return promise;
}
