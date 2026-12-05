import { supportedLocales } from "@workspace/i18n";
import { existsSync, globSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import type { ToolCatalogEntry } from "./tool-catalog-types";

import { toolPageLoaders } from "../../app/[locale]/tools/[slug]/tool-page-loaders";
import { loadToolDirectory } from "../../messages/tools/load-tool-directory";
import { routedTools, toolCatalog } from "./tool-catalog";
import { toolCategoryIds } from "./tool-catalog-types";

const translatedLocales = supportedLocales.filter(function isTranslated(locale) {
  return locale !== "en";
});

function selectSlug(entry: ToolCatalogEntry) {
  return entry.slug;
}

function hasInvalidCategory(entry: ToolCatalogEntry) {
  return (
    !toolCategoryIds.includes(entry.category) || Boolean(entry.alsoIn?.includes(entry.category))
  );
}

function listOwnRoutes() {
  return toolCatalog.flatMap(function selectHref(entry) {
    return entry.href ? [entry.href] : [];
  });
}

function hasNoPage(href: string) {
  return !existsSync(fileURLToPath(new URL(`../../app/[locale]${href}/page.tsx`, import.meta.url)));
}

const toolsDirectory = fileURLToPath(new URL("../../app/[locale]/tools/_tools", import.meta.url));

function listToolPageModules() {
  return globSync("*/*/*-page.tsx", { cwd: toolsDirectory }).filter(function isToolPage(path) {
    return readFileSync(`${toolsDirectory}/${path}`, "utf8").includes(
      "export default async function",
    );
  });
}

function importsUiEagerly(path: string) {
  return !/from "\.\/lazy-[\w-]+";/.test(readFileSync(`${toolsDirectory}/${path}`, "utf8"));
}

describe("tool catalog", function () {
  it("gives every tool a unique slug and a valid category", function () {
    const slugs = toolCatalog.map(selectSlug);
    expect(new Set(slugs).size).toBe(slugs.length);
    expect(toolCatalog.filter(hasInvalidCategory)).toEqual([]);
  });

  it("links tools with their own route to a page that exists", function () {
    expect(listOwnRoutes().filter(hasNoPage)).toEqual([]);
  });

  it("has a page for every tool served under /tools", function () {
    const missing = routedTools
      .filter(function hasNoLoader(entry) {
        return !(entry.slug in toolPageLoaders);
      })
      .map(selectSlug);
    expect(missing).toEqual([]);
    expect(Object.keys(toolPageLoaders)).toHaveLength(routedTools.length);
  });

  it("translates every tool's description in every language", async function () {
    const [english, ...directories] = await Promise.all([
      loadToolDirectory("en"),
      ...translatedLocales.map(loadToolDirectory),
    ]);
    const untranslated = directories.flatMap(function findUntranslated(directory, index) {
      return toolCatalog
        .filter(function isUntranslated(entry) {
          return directory[entry.description] === english[entry.description];
        })
        .map(function describeEntry(entry) {
          return `${String(translatedLocales[index])}: ${entry.slug}`;
        });
    });
    expect(untranslated).toEqual([]);
  });

  it("loads each tool's interface on demand so tool pages do not share one bundle", function () {
    const pages = listToolPageModules();
    expect(pages).toHaveLength(routedTools.length);
    expect(pages.filter(importsUiEagerly)).toEqual([]);
  });
});
