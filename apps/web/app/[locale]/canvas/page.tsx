import type { Metadata } from "next";
import type * as React from "react";

import type { CanvasLabels } from "./types";

import { JsonLd } from "../../../components/json-ld";
import { createPageMetadata, createWebApplicationStructuredData } from "../../../lib/seo";
import { getCanvasTranslator } from "../../../messages/canvas/get-translator";
import { getRequestLocale } from "../../get-request-locale";
import { CanvasTool } from "./canvas-tool";
import { loadCanvasSnapshot } from "./load-canvas-snapshot";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale();
  const translate = await getCanvasTranslator(locale);

  return createPageMetadata({
    title: translate("Shared Drawing Canvas"),
    description: translate(
      "Draw with everyone else on one shared canvas and watch their pens move live.",
    ),
    locale,
    path: "/canvas",
  });
}

export default async function CanvasPage(): Promise<React.JSX.Element> {
  const locale = await getRequestLocale();
  const translate = await getCanvasTranslator(locale);
  const labels: CanvasLabels = {
    drawingArea: translate("Shared drawing area"),
    loadFailed: translate("The saved drawing could not be loaded."),
    otherPainters: translate("Other people here: {count}"),
    saveDelayed: translate("Not saved yet. Trying again…"),
    size: translate("Size"),
    title: translate("Canvas"),
    you: translate("You"),
  };
  const structuredData = createWebApplicationStructuredData({
    name: translate("Shared Drawing Canvas"),
    description: translate(
      "Draw with everyone else on one shared canvas and watch their pens move live.",
    ),
    applicationCategory: "DesignApplication",
    browserRequirements: "Requires JavaScript and WebRTC",
    locale,
    path: "/canvas",
  });

  return (
    <>
      <h1 className="sr-only">{labels.title}</h1>
      <JsonLd value={structuredData} />
      <CanvasTool labels={labels} snapshotPromise={loadCanvasSnapshot()} />
    </>
  );
}
