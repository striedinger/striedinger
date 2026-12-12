"use client";
import type * as React from "react";
import type { ReactNode } from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useRef, useState } from "react";

import { hasText } from "../../lib/values";

type IosNavigationBarTitleDisplay = "large" | "inline" | "hidden" | "scroll-edge";

interface IosNavigationBarProps {
  readonly accessory?: ReactNode;
  readonly className?: string;
  readonly leading?: ReactNode;
  readonly subtitle?: string;
  readonly title: string;
  readonly titleDisplay?: IosNavigationBarTitleDisplay;
  readonly titleElement?: "h1" | "h2";
  readonly trailing?: ReactNode;
}

export function IosNavigationBar<Props extends IosNavigationBarProps>({
  accessory,
  className,
  leading,
  subtitle,
  title,
  titleDisplay = "large",
  titleElement = "h1",
  trailing,
}: Readonly<Props>): React.JSX.Element {
  const barRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const [isScrolledUnder, setIsScrolledUnder] = useState(false);
  const showsLargeTitle = titleDisplay === "large";
  const hidesTitle = titleDisplay === "hidden";

  useEffect(function observeScrollEdge(): (() => void) | undefined {
    const sentinel = sentinelRef.current;
    const bar = barRef.current;
    if (!sentinel || !bar || typeof IntersectionObserver === "undefined") return undefined;
    const observer = new IntersectionObserver(
      function updateScrollEdge<InputProps extends IntersectionObserverEntry>([
        entry,
      ]: readonly Readonly<InputProps>[]) {
        if (!entry || !entry.rootBounds || entry.rootBounds.height === 0) return;
        setIsScrolledUnder(!entry.isIntersecting);
      },
      {
        root: sentinel.closest("[data-ios-scroll]"),
        rootMargin: `-${bar.offsetHeight}px 0px 0px 0px`,
      },
    );
    observer.observe(sentinel);
    return function stopObservingScrollEdge() {
      observer.disconnect();
    };
  }, []);

  return (
    <>
      <div
        ref={barRef}
        data-scrolled={isScrolledUnder || undefined}
        className={cn(
          "group/bar sticky top-0 z-20 grid h-[calc(3.5rem+env(safe-area-inset-top))] shrink-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 px-[max(1rem,calc((100%-var(--ios-content-width,100%))/2+1rem))] pt-safe-plus-0",
          "before:pointer-events-none before:absolute before:inset-x-0 before:top-0 before:-z-10 before:h-[calc(100%+20px)] before:bg-linear-to-b before:from-(--ios-bar-edge,var(--ios-background)) before:from-35% before:to-transparent before:mask-[linear-gradient(to_bottom,black_55%,transparent)] before:opacity-0 before:transition-opacity before:duration-300 data-scrolled:before:opacity-100 data-scrolled:before:backdrop-blur-[3px] motion-reduce:before:transition-none",
          className,
        )}
      >
        <div className="flex min-w-0 items-center justify-start gap-2">{leading}</div>
        <div className="flex min-w-0 flex-col items-center justify-center">
          <Text
            as={showsLargeTitle ? "span" : titleElement}
            aria-hidden={showsLargeTitle || undefined}
            numberOfLines={1}
            className={cn(
              "max-w-[50vw] text-center text-ios-body font-semibold text-ios-label transition-opacity duration-200 motion-reduce:transition-none",
              (showsLargeTitle || titleDisplay === "scroll-edge") &&
                !isScrolledUnder &&
                "opacity-0",
              hidesTitle && "sr-only",
            )}
          >
            {title}
          </Text>
          {hasText(subtitle) && !showsLargeTitle && !hidesTitle ? (
            <Text
              as="span"
              numberOfLines={1}
              className="text-ios-caption1 text-ios-secondary-label"
            >
              {subtitle}
            </Text>
          ) : null}
        </div>
        <div className="flex min-w-0 items-center justify-end gap-2">{trailing}</div>
      </div>
      {showsLargeTitle ? (
        <div className="-mt-1 flex shrink-0 flex-col px-[max(1rem,calc((100%-var(--ios-content-width,100%))/2+1rem))] pb-2.5">
          <Text
            as={titleElement}
            numberOfLines={2}
            className="text-ios-large-title font-bold text-pretty text-ios-label"
          >
            {title}
          </Text>
          {hasText(subtitle) ? (
            <Text className="text-ios-subheadline text-ios-secondary-label">{subtitle}</Text>
          ) : null}
        </div>
      ) : null}
      <div ref={sentinelRef} aria-hidden="true" className="-mb-px h-px shrink-0" />
      {accessory}
    </>
  );
}
