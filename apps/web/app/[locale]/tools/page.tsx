import type { Metadata } from "next";
import type * as React from "react";

import { getAppSwitcherLabels } from "../../../components/ios/get-app-switcher-labels";
import { JsonLd } from "../../../components/json-ld";
import { createPageMetadata, createWebApplicationStructuredData } from "../../../lib/seo";
import { toolCategoriesWithTools } from "../../../lib/tools/tool-catalog";
import { getToolHref } from "../../../lib/tools/tool-catalog-types";
import { getTranslator } from "../../../messages/get-translator";
import { getToolDirectory } from "../../../messages/tools/get-tool-directory";
import { getRequestLocale } from "../../get-request-locale";
import { NativeToolLayout, nativeToolViewport } from "../native-tool-layout";
import { ToolsDirectory } from "./tools-directory";

export const viewport = nativeToolViewport;

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale();
  const translate = await getTranslator(locale);

  return createPageMetadata({
    title: translate("Free Private Tools"),
    description: translate(
      "Over 150 free tools for images, PDFs, video, data, code, and text that run entirely in your browser. Nothing is uploaded.",
    ),
    locale,
    path: "/tools",
  });
}

export default async function ToolsPage(): Promise<React.JSX.Element> {
  const locale = await getRequestLocale();
  const [translate, directory, switcherLabels] = await Promise.all([
    getTranslator(locale),
    getToolDirectory(locale),
    getAppSwitcherLabels(locale),
  ]);
  const description = translate(
    "Over 150 free tools for images, PDFs, video, data, code, and text that run entirely in your browser. Nothing is uploaded.",
  );
  const sections = toolCategoriesWithTools.map(function createSection({ category, tools }) {
    return {
      category,
      name: switcherLabels.categories[category],
      tools: tools.map(function createTool(entry) {
        return {
          category: entry.category,
          description: directory[entry.description] ?? entry.description,
          href: getToolHref(entry),
          keywords: entry.keywords.join(" "),
          name: directory[entry.name] ?? entry.name,
          slug: entry.slug,
        };
      }),
    };
  });
  const structuredData = createWebApplicationStructuredData({
    name: translate("Free Private Tools"),
    description,
    applicationCategory: "UtilitiesApplication",
    browserRequirements: "Requires JavaScript",
    locale,
    path: "/tools",
  });

  return (
    <NativeToolLayout
      href="/tools"
      tintClassName="[--ios-tint:#007aff] dark:[--ios-tint:#0a84ff]"
      title={translate("Tools")}
      contentWidth="48rem"
    >
      <JsonLd value={structuredData} />
      <ToolsDirectory
        description={description}
        labels={{
          cancelSearch: switcherLabels.cancelSearch,
          clearSearch: switcherLabels.clearSearch,
          noResults: switcherLabels.noResults,
          noResultsDescription: switcherLabels.noResultsDescription,
          searchTools: switcherLabels.searchTools,
        }}
        sections={sections}
      />
    </NativeToolLayout>
  );
}
