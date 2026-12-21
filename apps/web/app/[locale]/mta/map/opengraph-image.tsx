import {
  createToolOpenGraphImage,
  openGraphImageContentType,
  openGraphImageSize,
} from "../../../../lib/tool-open-graph-image";
import { getMtaTranslator } from "../../../../messages/mta/get-translator";
import { getRouteLocale } from "../../../get-request-locale";

interface OpenGraphImageProps {
  readonly params: Promise<{ readonly locale: string }>;
}

export const alt = "Live NYC Subway Map";
export const size = openGraphImageSize;
export const contentType = openGraphImageContentType;

export default async function OpenGraphImage({ params }: OpenGraphImageProps) {
  const locale = await getRouteLocale(params);
  const translate = await getMtaTranslator(locale);

  return createToolOpenGraphImage({
    title: translate("Live NYC Subway Map"),
    description: translate(
      "Watch every NYC subway train move across a live map and check departures from any station.",
    ),
  });
}
