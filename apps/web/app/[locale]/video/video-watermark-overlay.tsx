"use client";
import type * as React from "react";
import type { CSSProperties } from "react";

import type { PlayheadStore } from "./playhead-store";
import type { VideoWatermark } from "./types";

import { BlobImage } from "../../../components/blob-image";
import { usePlayheadTime } from "./playhead-store";
import {
  placeWatermark,
  watermarkBottomFraction,
  watermarkGapFraction,
  watermarkHeightFractions,
  watermarkMarginFraction,
  watermarkTextFraction,
} from "./watermark-layout";

interface VideoWatermarkOverlayProps {
  readonly playhead: PlayheadStore;
  readonly trimStart: number;
  readonly watermark: VideoWatermark;
}

export function VideoWatermarkOverlay({
  playhead,
  trimStart,
  watermark,
}: VideoWatermarkOverlayProps): React.JSX.Element {
  const { corner, visibility } = placeWatermark(
    usePlayheadTime(playhead) - trimStart,
    watermark.motion,
  );
  const height = watermarkHeightFractions[watermark.size] * 100;
  const margin = `${watermarkMarginFraction * 100}cqmin`;
  const text = watermark.text.trim();
  const style: CSSProperties = {
    fontSize: `${height * watermarkTextFraction}cqmin`,
    gap: `${height * watermarkGapFraction}cqmin`,
    height: `${height}cqmin`,
    opacity: watermark.opacity * visibility,
    ...(corner.startsWith("top")
      ? { top: margin }
      : { bottom: `${watermarkBottomFraction * 100}%` }),
    ...(corner.endsWith("left") ? { left: margin } : { right: margin }),
  };

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute flex items-center leading-none font-semibold whitespace-nowrap text-white drop-shadow-md drop-shadow-black/45"
      style={style}
    >
      {watermark.logo ? (
        <BlobImage alt="" blob={watermark.logo.blob} className="h-full w-auto" />
      ) : null}
      {text ? <span>{text}</span> : null}
    </div>
  );
}
