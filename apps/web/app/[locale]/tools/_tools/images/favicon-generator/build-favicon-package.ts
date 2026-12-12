import type { IconDesign, IconImage } from "./icon-design";

import { createZip } from "../../../../../../lib/tools/create-zip";
import { canvasToBlob } from "../../../../../../lib/tools/images";
import { createDrawingCanvas } from "../generators-shared/drawing-canvas";
import { encodeIco } from "./encode-ico";
import {
  androidIconFiles,
  createHeadSnippet,
  createIosContentsJson,
  createWebManifest,
  icoSizes,
  iosIconFiles,
  webIconFiles,
  type IconFile,
  type ManifestOptions,
} from "./favicon-files";
import { drawIcon } from "./icon-design";

export interface FaviconPackageOptions extends ManifestOptions {
  readonly includeAndroid: boolean;
  readonly includeIos: boolean;
}

function renderIcon<ImageType extends IconImage>(
  design: IconDesign,
  image: Readonly<ImageType> | undefined,
  file: Pick<IconFile, "kind" | "size">,
) {
  const canvas = createDrawingCanvas(file.size, file.size);
  drawIcon(canvas, file.size, design, image, file.kind);
  return canvasToBlob(canvas, "image/png");
}

export async function buildFaviconPackage<ImageType extends IconImage>(
  design: IconDesign,
  image: Readonly<ImageType> | undefined,
  options: FaviconPackageOptions,
) {
  const files = [
    ...webIconFiles,
    ...(options.includeIos ? iosIconFiles : []),
    ...(options.includeAndroid ? androidIconFiles : []),
  ];
  const entries: { readonly data: Blob | Uint8Array; readonly name: string }[] = await Promise.all(
    files.map(async function renderFile(file) {
      return { name: file.path, data: await renderIcon(design, image, file) };
    }),
  );
  const icoImages = await Promise.all(
    icoSizes.map(async function renderIcoImage(size) {
      const png = await renderIcon(design, image, { size, kind: "standard" });
      return { size, png: new Uint8Array(await png.arrayBuffer()) };
    }),
  );
  const svg = design.source === "image" ? image?.svg : undefined;
  entries.push(
    { name: "favicon.ico", data: encodeIco(icoImages) },
    { name: "site.webmanifest", data: new TextEncoder().encode(createWebManifest(options)) },
    {
      name: "favicon-tags.html",
      data: new TextEncoder().encode(
        createHeadSnippet({ hasSvg: Boolean(svg), themeColor: options.themeColor }),
      ),
    },
  );
  if (svg) entries.push({ name: "favicon.svg", data: svg });
  if (options.includeIos) {
    entries.push({
      name: "ios/AppIcon.appiconset/Contents.json",
      data: new TextEncoder().encode(createIosContentsJson()),
    });
  }
  return createZip(entries);
}
