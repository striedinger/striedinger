import type * as React from "react";
import type { ChangeEvent } from "react";

import { cn } from "@workspace/ui/lib/utils";

import { iosGlassClassName } from "../../../components/ios/ios-glass";

const minimumDotSize = 4;
const maximumDotSize = 28;

interface SizeSliderProps {
  readonly color: string;
  readonly label: string;
  readonly maximum: number;
  readonly onChange: (size: number) => void;
  readonly value: number;
}

export function SizeSlider<InputProps extends SizeSliderProps>({
  color,
  label,
  maximum,
  onChange,
  value,
}: Readonly<InputProps>): React.JSX.Element {
  const dotSize = minimumDotSize + (value / maximum) * (maximumDotSize - minimumDotSize);

  return (
    <label
      className={cn(
        "absolute top-1/2 right-[max(0.75rem,env(safe-area-inset-right))] z-10 flex w-13 -translate-y-1/2 flex-col items-center gap-2 rounded-full py-3 text-ios-label",
        iosGlassClassName,
      )}
    >
      <span className="text-ios-caption2 text-ios-secondary-label">{label}</span>
      <span
        className="flex size-8 items-center justify-center rounded-full bg-white"
        aria-hidden="true"
      >
        <span
          className="rounded-full ring-1 ring-ios-separator"
          style={{ backgroundColor: color, height: dotSize, width: dotSize }}
        />
      </span>
      <input
        type="range"
        min={1}
        max={maximum}
        step={1}
        value={Math.round(value)}
        className="h-36 w-11 cursor-pointer touch-none rounded-full accent-ios-tint outline-offset-0 [direction:rtl] [writing-mode:vertical-lr] focus-visible:outline-2 focus-visible:outline-ios-tint"
        onChange={function changeSize<EventType extends ChangeEvent<HTMLInputElement>>(
          event: Readonly<EventType>,
        ) {
          onChange(event.currentTarget.valueAsNumber);
        }}
      />
      <span className="text-ios-caption1 font-semibold tabular-nums" aria-hidden="true">
        {Math.round(value)}
      </span>
    </label>
  );
}
