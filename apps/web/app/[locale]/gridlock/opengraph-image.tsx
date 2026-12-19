import {
  createToolOpenGraphImage,
  openGraphImageContentType,
  openGraphImageSize,
} from "../../../lib/tool-open-graph-image";
import { getGridlockTranslator } from "../../../messages/gridlock/get-translator";
import { getRouteLocale } from "../../get-request-locale";

const descriptionKey =
  "Race go-karts through a cartoon Midtown Manhattan with pizza slices, homing pigeons, and sewer gators. Join one shared online world or race solo." as const;

interface OpenGraphImageProps {
  readonly params: Promise<{ readonly locale: string }>;
}

export const alt = "Gridlock Grand Prix";
export const size = openGraphImageSize;
export const contentType = openGraphImageContentType;

export default async function OpenGraphImage({ params }: OpenGraphImageProps) {
  const locale = await getRouteLocale(params);
  const translate = await getGridlockTranslator(locale);

  return createToolOpenGraphImage({
    title: translate("Gridlock Grand Prix"),
    description: translate(descriptionKey),
  });
}
