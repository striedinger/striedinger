import type { Locale } from "@workspace/i18n";

import type { IosAppSwitcherLabels } from "./ios-app-switcher-context";

import { getTranslator } from "../../messages/get-translator";

/** The app switcher's strings, translated on the server by each native app's layout. */
export async function getAppSwitcherLabels(locale: Locale): Promise<IosAppSwitcherLabels> {
  const translate = await getTranslator(locale);

  return {
    allTools: translate("All Tools"),
    apps: translate("Apps"),
    back: translate("Back"),
    cancelSearch: translate("Cancel Search"),
    categories: {
      images: translate("Images"),
      pdf: translate("PDF"),
      media: translate("Video and Audio"),
      data: translate("Data"),
      developer: translate("Developer"),
      text: translate("Text"),
      design: translate("Design"),
      files: translate("Files"),
      calculators: translate("Calculators"),
      utilities: translate("Utilities"),
      social: translate("Social"),
      security: translate("Security"),
    },
    clearSearch: translate("Clear Search"),
    close: translate("Close navigation"),
    home: translate("Home"),
    listening: translate("Now Playing"),
    locale,
    navigation: translate("Navigation"),
    noResults: translate("No Results"),
    noResultsDescription: translate("Check the spelling or try a new search."),
    notes: translate("Notes"),
    open: translate("Open apps menu"),
    podcasts: translate("Podcasts"),
    searchTools: translate("Search Tools"),
    stocks: translate("Stocks"),
    sudoku: translate("Sudoku"),
    tools: translate("Tools"),
    trains: translate("Trains"),
  };
}
