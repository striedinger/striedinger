import type { MetadataRoute } from "next";

import { supportedLocales, type Locale } from "@workspace/i18n";

import type { SitePath } from "../lib/locale-path";
import type { ReadonlyValue } from "../lib/values";

import { createLanguageAlternates, localizePath } from "../lib/locale-path";
import { getPopularPodcasts } from "../lib/podcasts/apple-podcasts";
import { siteUrl } from "../lib/seo";
import { routedTools } from "../lib/tools/tool-catalog";
import { getShowHref } from "./[locale]/podcasts/podcast-route";

const publicPaths = [
  "/",
  "/chat",
  "/drop",
  "/canvas",
  "/og",
  "/ip",
  "/javascript",
  "/image",
  "/pdf",
  "/json",
  "/svg",
  "/video",
  "/sudoku",
  "/mta",
  "/mta/map",
  "/stocks",
  "/podcasts",
  "/notes",
  "/tools",
] as const satisfies readonly SitePath[];

function createSitemapEntry(
  path: SitePath,
  locale: Locale,
  image?: string,
): MetadataRoute.Sitemap[number] {
  const localizedPath = localizePath(path, locale);
  const url = createAbsoluteUrl(localizedPath);
  const imageUrl =
    image ?? (localizedPath === "/" ? `${siteUrl}/opengraph-image` : `${url}/opengraph-image`);
  const languages = Object.fromEntries(
    Object.entries(createLanguageAlternates(path)).map(function createAbsoluteAlternate([
      language,
      alternatePath,
    ]: readonly [string, `/${string}`]) {
      return [language, createAbsoluteUrl(alternatePath)];
    }),
  );

  return {
    url,
    images: [imageUrl],
    alternates: { languages },
  };
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const popularPodcasts = await getPopularPodcasts();
  const pages = [
    ...publicPaths.map(function createPage(path) {
      return { path, image: undefined };
    }),
    ...routedTools.map(function createToolPage(entry) {
      return { path: `/tools/${entry.slug}` as const, image: undefined };
    }),
    ...popularPodcasts.map(function createShowPage(podcast) {
      return { path: getShowHref(podcast), image: podcast.artworkUrl };
    }),
  ];
  return pages.flatMap(function createLocalizedEntries<Entry extends (typeof pages)[number]>({
    path,
    image,
  }: ReadonlyValue<Entry>) {
    return supportedLocales.map(function createLocaleEntry(locale) {
      return createSitemapEntry(path, locale, image);
    });
  });
}

function createAbsoluteUrl(path: SitePath) {
  return path === "/" ? siteUrl : `${siteUrl}${path}`;
}
