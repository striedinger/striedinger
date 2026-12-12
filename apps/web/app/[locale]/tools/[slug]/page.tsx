import type { Metadata } from "next";
import type * as React from "react";

import { notFound } from "next/navigation";

import { JsonLd } from "../../../../components/json-ld";
import { createPageMetadata, createWebApplicationStructuredData } from "../../../../lib/seo";
import { findRoutedTool, routedTools } from "../../../../lib/tools/tool-catalog";
import { getToolDirectory } from "../../../../messages/tools/get-tool-directory";
import { getRequestLocale } from "../../../get-request-locale";
import { toolPageLoaders } from "./tool-page-loaders";

interface ToolPageProps {
  readonly params: Promise<{ readonly slug: string }>;
}

export function generateStaticParams() {
  return routedTools.map(function createParams(entry) {
    return { slug: entry.slug };
  });
}

export async function generateMetadata({ params }: ToolPageProps): Promise<Metadata> {
  const [{ slug }, locale] = await Promise.all([params, getRequestLocale()]);
  const entry = findRoutedTool(slug);
  if (!entry) notFound();
  const directory = await getToolDirectory(locale);

  return createPageMetadata({
    title: directory[entry.name] ?? entry.name,
    description: directory[entry.description] ?? entry.description,
    locale,
    path: `/tools/${entry.slug}`,
  });
}

export default async function ToolPage({ params }: ToolPageProps): Promise<React.JSX.Element> {
  const [{ slug }, locale] = await Promise.all([params, getRequestLocale()]);
  const entry = findRoutedTool(slug);
  const loadToolPage = toolPageLoaders[slug];
  if (!entry || !loadToolPage) notFound();
  const [directory, { default: ToolContent }] = await Promise.all([
    getToolDirectory(locale),
    loadToolPage(),
  ]);
  const structuredData = createWebApplicationStructuredData({
    name: directory[entry.name] ?? entry.name,
    description: directory[entry.description] ?? entry.description,
    applicationCategory: "UtilitiesApplication",
    browserRequirements: "Requires JavaScript",
    locale,
    path: `/tools/${entry.slug}`,
  });

  return (
    <>
      <JsonLd value={structuredData} />
      <ToolContent locale={locale} />
    </>
  );
}
