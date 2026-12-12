import type * as React from "react";
import type { ReactNode } from "react";

import { Text } from "@workspace/ui/components/text";

import { chartTones, type ChartTone } from "./chart-tones";

interface ChartFrameProps {
  readonly categories: readonly string[];
  readonly children: ReactNode;
  readonly heading: string;
  readonly legend: readonly { readonly label: string; readonly tone: ChartTone }[];
  readonly maxLabel: string;
  readonly midLabel: string;
  readonly minLabel: string;
}

export function ChartFrame<Props extends ChartFrameProps>({
  categories,
  children,
  heading,
  legend,
  maxLabel,
  midLabel,
  minLabel,
}: Readonly<Props>): React.JSX.Element {
  const middleCategory = categories[Math.floor((categories.length - 1) / 2)];
  const lastCategory = categories.at(-1);

  return (
    <figure className="flex flex-col gap-3 rounded-ios-xl bg-ios-grouped-cell px-4 pt-3 pb-4">
      <figcaption className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <Text as="span" className="text-ios-subheadline font-semibold text-ios-label">
          {heading}
        </Text>
        {legend.length > 1 ? (
          <span className="flex flex-wrap gap-x-3 gap-y-1">
            {legend.map(function renderLegendItem(item) {
              return (
                <Text
                  as="span"
                  key={item.label}
                  className="flex items-center gap-1.5 text-ios-caption1 text-ios-secondary-label"
                >
                  <span
                    aria-hidden="true"
                    className={`size-2.5 rounded-full ${chartTones[item.tone].swatch}`}
                  />
                  {item.label}
                </Text>
              );
            })}
          </span>
        ) : null}
      </figcaption>
      <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 gap-y-1">
        <div
          aria-hidden="true"
          className="flex h-44 flex-col justify-between text-right text-ios-caption2 text-ios-tertiary-label tabular-nums"
        >
          <span>{maxLabel}</span>
          <span>{midLabel}</span>
          <span>{minLabel}</span>
        </div>
        <div className="relative h-44 border-b border-ios-separator">
          <span
            aria-hidden="true"
            className="absolute inset-x-0 top-0 h-px scale-y-50 bg-ios-separator"
          />
          <span
            aria-hidden="true"
            className="absolute inset-x-0 top-1/2 h-px scale-y-50 bg-ios-separator"
          />
          {children}
        </div>
        <span />
        <div
          aria-hidden="true"
          className="flex justify-between text-ios-caption2 text-ios-tertiary-label tabular-nums"
        >
          <span>{categories[0]}</span>
          {categories.length > 2 ? <span>{middleCategory}</span> : null}
          {categories.length > 1 ? <span>{lastCategory}</span> : null}
        </div>
      </div>
    </figure>
  );
}
