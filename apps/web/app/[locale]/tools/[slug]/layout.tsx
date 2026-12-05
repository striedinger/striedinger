import type { ReactNode } from "react";

import { notFound } from "next/navigation";

import { findRoutedTool } from "../../../../lib/tools/tool-catalog";
import { toolCategoryAppearances } from "../../../../lib/tools/tool-categories";
import { getToolDirectory } from "../../../../messages/tools/get-tool-directory";
import { getRequestLocale } from "../../../get-request-locale";
import { NativeToolLayout, nativeToolViewport } from "../../native-tool-layout";

export const viewport = nativeToolViewport;

interface ToolLayoutProps {
  children: ReactNode;
  params: Promise<{ slug: string }>;
}

/** Every tool in the directory runs full screen like an installed iOS app, tinted by category. */
export default async function ToolLayout({ children, params }: ToolLayoutProps) {
  const [{ slug }, locale] = await Promise.all([params, getRequestLocale()]);
  const entry = findRoutedTool(slug);
  if (!entry) notFound();
  const directory = await getToolDirectory(locale);

  return (
    <NativeToolLayout
      href={`/tools/${entry.slug}`}
      tintClassName={toolCategoryAppearances[entry.category].tint}
      title={directory[entry.name] ?? entry.name}
      contentWidth={entry.width === "wide" ? "64rem" : "42rem"}
    >
      {children}
    </NativeToolLayout>
  );
}
