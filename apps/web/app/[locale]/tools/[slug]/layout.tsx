import type * as React from "react";
import type { ReactNode } from "react";

import { notFound } from "next/navigation";

import { findRoutedTool } from "../../../../lib/tools/tool-catalog";
import { toolCategoryAppearances } from "../../../../lib/tools/tool-categories";
import { getToolDirectory } from "../../../../messages/tools/get-tool-directory";
import { getRequestLocale } from "../../../get-request-locale";
import { NativeToolLayout, nativeToolViewport } from "../../native-tool-layout";

export const viewport = nativeToolViewport;

interface ToolLayoutProps {
  readonly children: ReactNode;
  readonly params: Promise<{ readonly slug: string }>;
}

export default async function ToolLayout<Props extends ToolLayoutProps>({
  children,
  params,
}: Readonly<Props>): Promise<React.JSX.Element> {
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
