"use client";
import type { PDFDocumentProxy } from "pdfjs-dist";

import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useRef, useState } from "react";

import { hasText } from "../../../../../../lib/values";
import { getPdfPageThumbnail } from "./pdf-thumbnails";

interface PdfPageThumbnailProps {
  alt: string;
  className?: string;
  document: PDFDocumentProxy;
  pageNumber: number;
  rotation?: number;
  width?: number;
}

export function PdfPageThumbnail({
  alt,
  className,
  document,
  pageNumber,
  rotation = 0,
  width = 240,
}: PdfPageThumbnailProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [isNearViewport, setIsNearViewport] = useState(false);
  const [thumbnail, setThumbnail] = useState<{ key: string; url: string }>();
  const key = `${pageNumber}:${width}`;

  useEffect(function watchVisibility() {
    const container = containerRef.current;
    if (!container) return undefined;
    const observer = new IntersectionObserver(
      function handleIntersection(entries) {
        const entry = entries.at(-1);
        if (entry) setIsNearViewport(entry.isIntersecting);
      },
      { rootMargin: "400px 0px" },
    );
    observer.observe(container);
    return function stopWatching() {
      observer.disconnect();
    };
  }, []);

  useEffect(
    function renderThumbnail() {
      if (!isNearViewport) return undefined;
      const controller = new AbortController();
      async function render() {
        try {
          const url = await getPdfPageThumbnail(document, pageNumber, width, controller.signal);
          if (!controller.signal.aborted) setThumbnail({ key: `${pageNumber}:${width}`, url });
        } catch {}
      }
      void render();
      return function cancelThumbnail() {
        controller.abort();
      };
    },
    [document, isNearViewport, pageNumber, width],
  );

  const url = thumbnail?.key === key ? thumbnail.url : undefined;

  return (
    <div
      ref={containerRef}
      className={cn("relative flex aspect-square items-center justify-center", className)}
    >
      {hasText(url) ? (
        // oxlint-disable-next-line nextjs/no-img-element
        <img
          src={url}
          alt={alt}
          draggable={false}
          className="max-h-full max-w-full bg-white object-contain shadow-ios-raised transition-transform duration-200 ease-ios motion-reduce:transition-none"
          style={rotation ? { transform: `rotate(${rotation}deg)` } : undefined}
        />
      ) : (
        <span
          role="img"
          aria-label={alt}
          className="aspect-3/4 h-full max-h-full animate-pulse bg-white/80 shadow-ios-raised motion-reduce:animate-none"
        />
      )}
    </div>
  );
}
