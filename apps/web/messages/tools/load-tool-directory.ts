import type { Locale } from "@workspace/i18n";

import { loadCalculatorsDirectory } from "./calculators/directory/load-directory";
import { loadDataDirectory } from "./data/directory/load-directory";
import { loadDesignDirectory } from "./design/directory/load-directory";
import { loadDeveloperDirectory } from "./developer/directory/load-directory";
import { loadFilesDirectory } from "./files/directory/load-directory";
import { loadImagesDirectory } from "./images/directory/load-directory";
import { loadMediaDirectory } from "./media/directory/load-directory";
import { loadPdfDirectory } from "./pdf/directory/load-directory";
import { loadSecurityDirectory } from "./security/directory/load-directory";
import { loadSocialDirectory } from "./social/directory/load-directory";
import { loadTextDirectory } from "./text/directory/load-directory";
import { loadUtilitiesDirectory } from "./utilities/directory/load-directory";

/**
 * The translated names and descriptions of every tool, keyed by their English source text.
 * Each category's directory is its own small chunk, so the app switcher loads them on demand.
 */
export async function loadToolDirectory(locale: Locale): Promise<Readonly<Record<string, string>>> {
  const directories = await Promise.all([
    loadImagesDirectory(locale),
    loadPdfDirectory(locale),
    loadMediaDirectory(locale),
    loadDataDirectory(locale),
    loadDeveloperDirectory(locale),
    loadTextDirectory(locale),
    loadDesignDirectory(locale),
    loadFilesDirectory(locale),
    loadCalculatorsDirectory(locale),
    loadUtilitiesDirectory(locale),
    loadSocialDirectory(locale),
    loadSecurityDirectory(locale),
  ]);
  return Object.assign({}, ...directories) as Readonly<Record<string, string>>;
}
