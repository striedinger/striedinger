import type { ReactNode } from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";

import type { SvgPreviewBackground } from "./types";

import { hasText } from "../../../lib/values";
import { createSvgDataUrl } from "./export-svg-png";

interface SvgPreviewProps {
  accessory: ReactNode;
  background: SvgPreviewBackground;
  emptyLabel: string;
  isStale: boolean;
  label: string;
  source: string | null;
}

export function SvgPreview({
  accessory,
  background,
  emptyLabel,
  isStale,
  label,
  source,
}: SvgPreviewProps) {
  return (
    <div
      className={cn(
        "relative h-72 overflow-hidden rounded-ios-2xl transition-colors duration-300 motion-reduce:transition-none sm:h-96 lg:h-full",
        background === "grid" && "bg-ios-checkerboard",
        background === "light" && "bg-white",
        background === "dark" && "bg-black",
      )}
    >
      <div
        data-stale={isStale ? "" : undefined}
        className="flex size-full items-center justify-center p-8 transition-opacity duration-200 data-stale:opacity-50 motion-reduce:transition-none"
      >
        {hasText(source) ? (
          // oxlint-disable-next-line nextjs/no-img-element
          <img
            alt={label}
            src={createSvgDataUrl(source)}
            className="size-full object-contain drop-shadow-sm"
            draggable={false}
          />
        ) : (
          <Text className="max-w-xs text-center text-ios-subheadline text-ios-secondary-label">
            {emptyLabel}
          </Text>
        )}
      </div>
      <div className="absolute top-3 right-3">{accessory}</div>
    </div>
  );
}
