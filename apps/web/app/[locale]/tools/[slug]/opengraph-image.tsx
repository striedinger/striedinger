import { notFound } from "next/navigation";

import {
  createToolOpenGraphImage,
  openGraphImageContentType,
  openGraphImageSize,
} from "../../../../lib/tool-open-graph-image";
import { findRoutedTool } from "../../../../lib/tools/tool-catalog";
import { getToolDirectory } from "../../../../messages/tools/get-tool-directory";
import { getRouteLocale } from "../../../get-request-locale";

interface OpenGraphImageProps {
  readonly params: Promise<{ readonly locale: string; readonly slug: string }>;
}

export const alt = "Hugo Striedinger Tools";
export const size = openGraphImageSize;
export const contentType = openGraphImageContentType;

export default async function OpenGraphImage({ params }: OpenGraphImageProps) {
  const [locale, { slug }] = await Promise.all([getRouteLocale(params), params]);
  const entry = findRoutedTool(slug);
  if (!entry) notFound();
  const directory = await getToolDirectory(locale);

  return createToolOpenGraphImage({
    title: directory[entry.name] ?? entry.name,
    description: directory[entry.description] ?? entry.description,
  });
}
