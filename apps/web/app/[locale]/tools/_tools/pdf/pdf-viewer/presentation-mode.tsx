"use client";
import type { PDFDocumentProxy } from "pdfjs-dist";
import type * as React from "react";

import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import type { ViewerPageBox } from "./viewer-geometry";

import { usePageCanvas } from "./use-page-canvas";
import { getPageSize } from "./viewer-geometry";

interface PresentationModeProps {
  readonly boxes: readonly ViewerPageBox[];
  readonly document: PDFDocumentProxy;
  readonly exitLabel: string;
  readonly hint: string;
  readonly onExit: (pageNumber: number) => void;
  readonly startPage: number;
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

export function PresentationMode<Props extends PresentationModeProps>({
  boxes,
  document,
  exitLabel,
  hint,
  onExit,
  startPage,
}: Readonly<Props>) {
  const containerRef = useRef<HTMLDialogElement>(null);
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
    if (container && !container.open) container.showModal();
    container?.focus();
    if (container?.requestFullscreen) {
      container.requestFullscreen().catch(function stayInWindow() {});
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
    function handleKey<EventType extends KeyboardEvent>(event: Readonly<EventType>) {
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
    (
      <dialog
        ref={containerRef}

        aria-label={hint}

        className={cn(
          "fixed inset-0 z-50 m-0 flex size-full max-h-none max-w-none items-center justify-center border-0 p-0 outline-none select-none",
          blackout === "white" ? "bg-white" : "bg-black",
        )}
      >
        <button
          type="button"
          aria-label={hint}
          className="absolute inset-0 cursor-default outline-none"
          onClick={function advanceOnClick<EventType extends React.MouseEvent<HTMLButtonElement>>(
            event: Readonly<EventType>,
          ) {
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
      </dialog>
    ) satisfies React.JSX.Element,
    globalThis.document.body,
  );
}
