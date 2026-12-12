"use client";
import type { PDFDocumentProxy } from "pdfjs-dist";
import type * as React from "react";

import type { DisplaySize } from "../documents-shared/use-pdf-page-sizes";
import type { Stamp } from "./stamp-layout";

import { hasText } from "../../../../../../lib/values";
import { PdfPageView } from "../documents-shared/pdf-page-view";

interface StampPreviewProps {
  readonly color: string;
  readonly document: PDFDocumentProxy;
  readonly fontFamily: string;
  readonly fontWeight: "normal" | "bold";
  readonly imageUrl: string | undefined;
  readonly label: string;
  readonly pageNumber: number;
  readonly size: DisplaySize;
  readonly stamps: readonly Stamp[];
}

const textAnchors = { end: "end", middle: "middle", start: "start" } as const;

export function StampPreview<Props extends StampPreviewProps>({
  color,
  document,
  fontFamily,
  fontWeight,
  imageUrl,
  label,
  pageNumber,
  size,
  stamps,
}: Readonly<Props>): React.JSX.Element {
  return (
    <PdfPageView
      document={document}
      pageNumber={pageNumber}
      label={label}
      className="rounded-ios-xs"
    >
      <svg
        viewBox={`0 0 ${size.width} ${size.height}`}
        aria-hidden="true"
        className="pointer-events-none size-full"
      >
        {stamps.map(function renderStamp(stamp, index) {
          const key = `${stamp.kind}-${index}`;
          if (stamp.kind === "image") {
            if (!hasText(imageUrl)) return null;
            const centerY = size.height - stamp.centerY;
            return (
              <image
                key={key}
                href={imageUrl}
                x={stamp.centerX - stamp.width / 2}
                y={centerY - stamp.height / 2}
                width={stamp.width}
                height={stamp.height}
                opacity={stamp.opacity}
                preserveAspectRatio="none"
                transform={`rotate(${-stamp.rotate} ${stamp.centerX} ${centerY})`}
              />
            );
          }
          const y = size.height - stamp.y;
          return (
            <text
              key={key}
              x={stamp.x}
              y={y}
              fill={color}
              opacity={stamp.opacity}
              fontSize={stamp.size}
              fontFamily={fontFamily}
              fontWeight={fontWeight}
              textAnchor={textAnchors[stamp.align]}
              transform={`rotate(${-stamp.rotate} ${stamp.x} ${y})`}
              className="whitespace-pre"
            >
              {stamp.text}
            </text>
          );
        })}
      </svg>
    </PdfPageView>
  );
}
