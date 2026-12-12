"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { useEffect, useRef, useState } from "react";

import type { RenderedPair } from "./render-comparison";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { CompareCanvas } from "./compare-canvas";

export type CompareView = "side-by-side" | "overlay" | "blink" | "difference";

interface CompareViewerProps {
  readonly difference: ImageData;
  readonly labels: {
    readonly blinkSwitch: string;
    readonly firstName: string;
    readonly overlayHint: string;
    readonly secondName: string;
  };
  readonly overlay: ImageData;
  readonly pair: RenderedPair;
  readonly view: CompareView;
  readonly zoom: number;
}

export function CompareViewer<Props extends CompareViewerProps>({
  difference,
  labels,
  overlay,
  pair,
  view,
  zoom,
}: Readonly<Props>): React.JSX.Element {
  const firstScrollRef = useRef<HTMLDivElement>(null);
  const secondScrollRef = useRef<HTMLDivElement>(null);
  const syncingRef = useRef(false);
  const [showSecond, setShowSecond] = useState(false);

  useEffect(
    function blink(): (() => void) | undefined {
      if (view !== "blink") return undefined;
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return undefined;
      const intervalId = window.setInterval(function toggle() {
        setShowSecond(function flip(previous) {
          return !previous;
        });
      }, 700);
      return function stopBlinking() {
        window.clearInterval(intervalId);
      };
    },
    [view],
  );

  function syncScroll<SourceType extends HTMLDivElement, TargetType extends HTMLDivElement>(
    source: Readonly<SourceType> | null,
    target: Readonly<TargetType> | null,
  ) {
    if (!source || !target || syncingRef.current) return;
    syncingRef.current = true;
    target.scrollTo(source.scrollLeft, source.scrollTop);
    window.requestAnimationFrame(function release() {
      syncingRef.current = false;
    });
  }

  const canvasWidth = `${zoom}%`;
  const canvasClassName = "block h-auto max-w-none bg-white";
  const frameClassName =
    "max-h-160 overflow-auto rounded-ios-xl bg-ios-grouped-cell p-2 shadow-ios-raised";

  if (view === "side-by-side") {
    const sides = [
      {
        image: pair.first,
        label: labels.firstName,
        ref: firstScrollRef,
        other: secondScrollRef,
      },
      {
        image: pair.second,
        label: labels.secondName,
        ref: secondScrollRef,
        other: firstScrollRef,
      },
    ];
    return (
      <div className="grid grid-cols-2 gap-3">
        {sides.map(function renderSide<Side extends (typeof sides)[number]>(side: Readonly<Side>) {
          return (
            <div key={side.label} className="flex min-w-0 flex-col gap-1.5">
              <Text
                as="span"
                className="px-2 text-ios-footnote font-semibold text-ios-secondary-label"
              >
                {side.label}
              </Text>
              <div
                ref={side.ref}
                className={frameClassName}
                onScroll={function syncOther() {
                  syncScroll(side.ref.current, side.other.current);
                }}
              >
                <CompareCanvas
                  image={side.image}
                  label={side.label}
                  className={canvasClassName}
                  width={canvasWidth}
                />
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  const image =
    view === "overlay"
      ? overlay
      : view === "difference"
        ? difference
        : showSecond
          ? pair.second
          : pair.first;
  const imageLabel =
    view === "blink" ? (showSecond ? labels.secondName : labels.firstName) : labels.overlayHint;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex min-h-8 items-center justify-between gap-3 px-2">
        <Text as="span" aria-live="polite" className="text-ios-footnote text-ios-secondary-label">
          {imageLabel}
        </Text>
        {view === "blink" ? (
          <button
            type="button"
            className={iosChipButtonClassName}
            onClick={function toggleImage() {
              setShowSecond(!showSecond);
            }}
          >
            {labels.blinkSwitch}
          </button>
        ) : null}
      </div>
      <div className={frameClassName}>
        <CompareCanvas
          image={image}
          label={imageLabel}
          className={canvasClassName}
          width={canvasWidth}
        />
      </div>
    </div>
  );
}
