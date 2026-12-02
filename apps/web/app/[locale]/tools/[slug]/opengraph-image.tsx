import {
  createToolOpenGraphImage,
  openGraphImageContentType,
  openGraphImageSize,
} from "../../../../lib/tool-open-graph-image";
import { findRoutedTool } from "../../../../lib/tools/tool-catalog";
import { getToolDirectory } from "../../../../messages/tools/get-tool-directory";
import { getRouteLocale } from "../../../get-request-locale";

interface OpenGraphImageProps {
  params: Promise<{ locale: string; slug: string }>;
}

export const alt = "Hugo Striedinger Tools";
export const size = openGraphImageSize;
export const contentType = openGraphImageContentType;

export default async function OpenGraphImage({ params }: OpenGraphImageProps) {
  const [locale, { slug }] = await Promise.all([getRouteLocale(params), params]);
  const directory = await getToolDirectory(locale);
  const entry = findRoutedTool(slug);
  const name = entry ? (directory[entry.name] ?? entry.name) : "Tools";
  const description = entry ? (directory[entry.description] ?? entry.description) : "";

  return createToolOpenGraphImage({ title: name, description });
}
