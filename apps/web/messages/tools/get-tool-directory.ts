import type { Locale } from "@workspace/i18n";

import { cache } from "react";

import { loadToolDirectory } from "./load-tool-directory";

/** The translated tool directory, loaded once per request. */
export const getToolDirectory = cache(function getDirectory(locale: Locale) {
  return loadToolDirectory(locale);
});
