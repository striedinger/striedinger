import {
  createToolOpenGraphImage,
  openGraphImageContentType,
  openGraphImageSize,
} from "../../../lib/tool-open-graph-image";
import { getCanvasTranslator } from "../../../messages/canvas/get-translator";
import { getRouteLocale } from "../../get-request-locale";

interface OpenGraphImageProps {
  readonly params: Promise<{ readonly locale: string }>;
}

export const alt = "Shared Drawing Canvas";
export const size = openGraphImageSize;
export const contentType = openGraphImageContentType;

export default async function OpenGraphImage({ params }: OpenGraphImageProps) {
  const locale = await getRouteLocale(params);
  const translate = await getCanvasTranslator(locale);

  return createToolOpenGraphImage({
    title: translate("Shared Drawing Canvas"),
    description: translate(
      "Draw with everyone else on one shared canvas and watch their pens move live.",
    ),
  });
}
