import { degrees, PDFDocument, type PDFImage } from "pdf-lib";

import type { StandardFontFamily } from "../documents-shared/pdf-css-fonts";
import type { PreparedTextRun } from "../documents-shared/pdf-lib-drawing";
import type { StampContext, StampSettings } from "./stamp-layout";

import { processBatch } from "../../../../../../lib/batch";
import {
  createFontCache,
  drawInDisplaySpace,
  getPageGeometry,
  prepareTextRun,
} from "../documents-shared/pdf-lib-drawing";
import { layoutStamps } from "./stamp-layout";

export interface StampFont {
  readonly bold: boolean;
  readonly color: string;
  readonly family: StandardFontFamily;
}

export async function stampPdf(
  bytes: Readonly<Uint8Array>,
  settings: StampSettings,
  pageIndexes: readonly number[],
  context: StampContext,
  font: StampFont,
  watermarkImage:
    | { readonly bytes: Readonly<Uint8Array>; readonly type: "image/png" | "image/jpeg" }
    | undefined,
) {
  const document = await PDFDocument.load(bytes, { updateMetadata: false });
  const getFont = createFontCache(document);
  const pages = document.getPages();
  const runs = new Map<string, PreparedTextRun>();
  let image: PDFImage | undefined;
  if (settings.mode === "watermark" && settings.watermark.kind === "image" && watermarkImage) {
    image =
      watermarkImage.type === "image/png"
        ? await document.embedPng(watermarkImage.bytes)
        : await document.embedJpg(watermarkImage.bytes);
  }

  for await (const [ordinal, pageIndex] of processBatch(pageIndexes.entries())) {
    const page = pages[pageIndex];
    if (!page) continue;
    const geometry = getPageGeometry(page);
    const stamps = layoutStamps(
      settings,
      {
        index: pageIndex,
        ordinal,
        size: { height: geometry.displayHeight, width: geometry.displayWidth },
      },
      { pageCount: pages.length, stampedCount: pageIndexes.length },
      context,
    );
    for await (const stamp of processBatch(stamps)) {
      if (stamp.kind !== "text" || runs.has(`${stamp.size}|${stamp.text}`)) continue;

      const run = await prepareTextRun(document, getFont, stamp.text, {
        bold: font.bold,
        color: font.color,
        family: font.family,
        size: stamp.size,
      });
      runs.set(`${stamp.size}|${stamp.text}`, run);
    }
    drawInDisplaySpace(page, geometry, function drawStamps() {
      for (const stamp of stamps) {
        const radians = (stamp.rotate * Math.PI) / 180;
        if (stamp.kind === "image") {
          if (!image) continue;
          page.drawImage(image, {
            height: stamp.height,
            opacity: stamp.opacity,
            rotate: degrees(stamp.rotate),
            width: stamp.width,
            x:
              stamp.centerX -
              (Math.cos(radians) * stamp.width) / 2 +
              (Math.sin(radians) * stamp.height) / 2,
            y:
              stamp.centerY -
              (Math.sin(radians) * stamp.width) / 2 -
              (Math.cos(radians) * stamp.height) / 2,
          });
          continue;
        }
        const run = runs.get(`${stamp.size}|${stamp.text}`);
        if (!run) continue;
        const offset =
          stamp.align === "middle" ? run.width / 2 : stamp.align === "end" ? run.width : 0;
        run.draw(page, {
          opacity: stamp.opacity,
          rotate: stamp.rotate,
          x: stamp.x - Math.cos(radians) * offset,
          y: stamp.y - Math.sin(radians) * offset,
        });
      }
    });
  }
  return document.save();
}
