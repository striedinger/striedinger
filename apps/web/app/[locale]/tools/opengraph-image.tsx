import {
  createToolOpenGraphImage,
  openGraphImageContentType,
  openGraphImageSize,
} from "../../../lib/tool-open-graph-image";
import { getTranslator } from "../../../messages/get-translator";
import { getRouteLocale } from "../../get-request-locale";

interface OpenGraphImageProps {
  readonly params: Promise<{ readonly locale: string }>;
}

export const alt = "Free Private Tools";
export const size = openGraphImageSize;
export const contentType = openGraphImageContentType;

export default async function OpenGraphImage({ params }: OpenGraphImageProps) {
  const locale = await getRouteLocale(params);
  const translate = await getTranslator(locale);

  return createToolOpenGraphImage({
    title: translate("Free Private Tools"),
    description: translate(
      "Over 150 free tools for images, PDFs, video, data, code, and text that run entirely in your browser. Nothing is uploaded.",
    ),
  });
}
