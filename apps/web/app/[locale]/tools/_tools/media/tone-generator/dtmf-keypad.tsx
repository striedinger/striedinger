"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";

import type { DtmfKey } from "./tone-signals";

import { dtmfFrequencies, dtmfKeys } from "./tone-signals";

interface DtmfKeypadProps {
  readonly label: string;
  readonly onPress: (key: DtmfKey) => void;
  readonly onRelease: () => void;
}

export function DtmfKeypad({ label, onPress, onRelease }: DtmfKeypadProps): React.JSX.Element {
  return (
    <fieldset aria-label={label} className="grid grid-cols-4 gap-3 px-4">
      {dtmfKeys.map(function renderKey(key) {
        const { high, low } = dtmfFrequencies(key);
        return (
          <button
            key={key}
            type="button"
            aria-label={`${key} (${low} + ${high} Hz)`}
            className="flex aspect-square flex-col items-center justify-center rounded-full bg-ios-grouped-cell shadow-ios-raised outline-none select-none focus-visible:ring-2 focus-visible:ring-ios-tint/50 active:bg-ios-fill"
            onPointerDown={function pressKey<
              EventType extends React.PointerEvent<HTMLButtonElement>,
            >(event: Readonly<EventType>) {
              event.currentTarget.setPointerCapture(event.pointerId);
              onPress(key);
            }}
            onPointerUp={onRelease}
            onPointerCancel={onRelease}
            onKeyDown={function pressWithKeyboard<
              EventType extends React.KeyboardEvent<HTMLButtonElement>,
            >(event: Readonly<EventType>) {
              if ((event.key === "Enter" || event.key === " ") && !event.repeat) {
                event.preventDefault();
                onPress(key);
              }
            }}
            onKeyUp={function releaseWithKeyboard<
              EventType extends React.KeyboardEvent<HTMLButtonElement>,
            >(event: Readonly<EventType>) {
              if (event.key === "Enter" || event.key === " ") onRelease();
            }}
          >
            <Text as="span" className="text-ios-title2 font-semibold text-ios-label">
              {key}
            </Text>
            <Text as="span" className="text-ios-caption2 text-ios-secondary-label tabular-nums">
              {low}/{high}
            </Text>
          </button>
        );
      })}
    </fieldset>
  );
}
