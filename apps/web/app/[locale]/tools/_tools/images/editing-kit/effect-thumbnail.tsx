"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useRef } from "react";

import type { ImageEffectId } from "./image-effect-catalog";

import { consumeResult } from "../../../../../../lib/consume-result";
import { paintImageData } from "./canvas";
import { getDefaultEffectValues } from "./image-effect-catalog";
import { pixelStepsClient } from "./pixel-steps-client";

interface EffectThumbnailProps {
  readonly base: ImageData;
  readonly effect: ImageEffectId | null;
  readonly isSelected: boolean;
  readonly label: string;
  readonly onSelect: () => void;
  readonly scale: number;
}

export function EffectThumbnail<Props extends EffectThumbnailProps>({
  base,
  effect,
  isSelected,
  label,
  onSelect,
  scale,
}: Readonly<Props>): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(
    function renderThumbnail() {
      const controller = new AbortController();
      const steps = effect
        ? [{ kind: "effect" as const, effect, values: getDefaultEffectValues(effect) }]
        : [];
      void consumeResult(
        pixelStepsClient.process(base, { steps, scale }, controller.signal),
        function paintThumbnail<ImageType extends ImageData>(image: Readonly<ImageType>) {
          if (!controller.signal.aborted && canvasRef.current)
            paintImageData(canvasRef.current, image);
        },
      ).catch(function ignoreThumbnailError() {});
      return function cancelThumbnail() {
        controller.abort();
      };
    },
    [base, effect, scale],
  );

  return (
    <li>
      <button
        type="button"
        aria-pressed={isSelected}
        className="flex w-full flex-col items-center gap-1.5 rounded-ios-md p-1 outline-none focus-visible:ring-2 focus-visible:ring-ios-tint"
        onClick={onSelect}
      >
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          className={cn(
            "aspect-square w-full rounded-ios-sm bg-ios-fill object-cover",
            isSelected && "ring-2 ring-ios-tint ring-offset-2 ring-offset-ios-grouped-cell",
          )}
        />
        <Text
          as="span"
          className={cn(
            "w-full truncate text-center text-ios-caption1",
            isSelected ? "font-semibold text-ios-tint" : "text-ios-secondary-label",
          )}
        >
          {label}
        </Text>
      </button>
    </li>
  );
}
