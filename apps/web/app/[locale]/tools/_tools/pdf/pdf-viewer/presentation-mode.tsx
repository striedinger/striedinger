"use client";

import type { PDFDocumentProxy } from "pdfjs-dist";

import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import type { ViewerPageBox } from "./viewer-geometry";

import { usePageCanvas } from "./use-page-canvas";
import { getPageSize } from "./viewer-geometry";

interface PresentationModeProps {
  boxes: readonly ViewerPageBox[];
  document: PDFDocumentProxy;
  exitLabel: string;
  hint: string;
  onExit: (pageNumber: number) => void;
  startPage: number;
}

type Blackout = "none" | "black" | "white";

const nextKeys = new Set(["ArrowRight", "ArrowDown", " ", "PageDown", "Enter", "n"]);
const previousKeys = new Set(["ArrowLeft", "ArrowUp", "PageUp", "Backspace", "p"]);

function useScreenSize() {
  const [size, setSize] = useState({ height: 0, width: 0 });
  useEffect(function trackScreenSize() {
    function measure() {
      setSize({ height: window.innerHeight, width: window.innerWidth });
    }
    measure();
    window.addEventListener("resize", measure);
    return function stopTracking() {
      window.removeEventListener("resize", measure);
    };
  }, []);
  return size;
}

/**
 * Shows one page at a time, as large as the screen allows, in fullscreen where the browser
 * supports it. Arrows, Space, Enter, and clicks move between pages; B and W switch to a black
 * or white screen; Escape leaves.
 */
export function PresentationMode({
  boxes,
  document,
  exitLabel,
  hint,
  onExit,
  startPage,
}: PresentationModeProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [pageNumber, setPageNumber] = useState(startPage);
  const [blackout, setBlackout] = useState<Blackout>("none");
  const screen = useScreenSize();
  const pageCount = boxes.length;
  const box = boxes[pageNumber - 1];
  const pageSize = box ? getPageSize(box) : { height: 792, width: 612 };
  const scale =
    screen.width > 0 ? Math.min(screen.width / pageSize.width, screen.height / pageSize.height) : 1;
  const isDrawn = usePageCanvas(canvasRef, document, pageNumber, scale);
  const wasFullscreenRef = useRef(false);

  function go(step: number) {
    setBlackout("none");
    setPageNumber(function movePage(current) {
      return Math.min(pageCount, Math.max(1, current + step));
    });
  }

  function exit() {
    if (globalThis.document.fullscreenElement) void globalThis.document.exitFullscreen();
    onExit(pageNumber);
  }

  useEffect(function enterFullscreen() {
    const container = containerRef.current;
    container?.focus();
    if (container?.requestFullscreen) {
      container.requestFullscreen().catch(function stayInWindow() {
        return undefined;
      });
    }
  }, []);

  useEffect(
    function leaveWhenFullscreenEnds() {
      function handleFullscreenChange() {
        if (globalThis.document.fullscreenElement) {
          wasFullscreenRef.current = true;
          return;
        }
        if (wasFullscreenRef.current) onExit(pageNumber);
      }
      globalThis.document.addEventListener("fullscreenchange", handleFullscreenChange);
      return function stopListening() {
        globalThis.document.removeEventListener("fullscreenchange", handleFullscreenChange);
      };
    },
    [onExit, pageNumber],
  );

  useEffect(function handlePresentationKeys() {
    function handleKey(event: KeyboardEvent) {
      const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
      if (nextKeys.has(key)) go(1);
      else if (previousKeys.has(key)) go(-1);
      else if (key === "Home") go(-pageCount);
      else if (key === "End") go(pageCount);
      else if (key === "b" || key === ".") {
        setBlackout(blackout === "black" ? "none" : "black");
      } else if (key === "w" || key === ",") {
        setBlackout(blackout === "white" ? "none" : "white");
      } else if (key === "Escape") exit();
      else return;
      event.preventDefault();
    }
    window.addEventListener("keydown", handleKey);
    return function stopListening() {
      window.removeEventListener("keydown", handleKey);
    };
  });

  return createPortal(
    <div
      ref={containerRef}
      role="dialog"
      aria-modal="true"
      aria-label={hint}
      tabIndex={-1}
      className={cn(
        "fixed inset-0 z-50 flex items-center justify-center outline-none select-none",
        blackout === "white" ? "bg-white" : "bg-black",
      )}
    >
      <button
        type="button"
        aria-label={hint}
        className="absolute inset-0 cursor-default outline-none"
        onClick={function advanceOnClick(event) {
          const bounds = event.currentTarget.getBoundingClientRect();
          go(event.clientX - bounds.left < bounds.width / 4 ? -1 : 1);
        }}
      />
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className={cn(
          "pointer-events-none relative bg-white",
          blackout === "none" && isDrawn ? "opacity-100" : "opacity-0",
        )}
        style={{
          height: Math.floor(pageSize.height * scale),
          width: Math.floor(pageSize.width * scale),
        }}
      />
      <button
        type="button"
        className="absolute top-3 right-3 rounded-full bg-ios-gray5-dark/70 px-3 py-1.5 text-ios-footnote text-white opacity-0 backdrop-blur-md transition-opacity hover:opacity-100 focus-visible:opacity-100"
        onClick={exit}
      >
        {exitLabel}
      </button>
    </div>,
    globalThis.document.body,
  );
}
