import type * as React from "react";

import { Text } from "@workspace/ui/components/text";

import type { FrequencyScale } from "./spectrogram-scale";

import { axisFrequencies, formatFrequencyLabel, frequencyToPosition } from "./spectrogram-scale";

interface FrequencyAxisProps {
  readonly nyquist: number;
  readonly scale: FrequencyScale;
}

export function FrequencyAxis({ nyquist, scale }: FrequencyAxisProps): React.JSX.Element {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0">
      {axisFrequencies(nyquist, scale).map(function renderTick(frequency) {
        const bottom = frequencyToPosition(frequency, nyquist, scale) * 100;
        return (
          <div
            key={frequency}
            className="absolute inset-x-0 border-t border-white/20"
            style={{ bottom: `${bottom}%` }}
          >
            <Text
              as="span"
              className="absolute bottom-0.5 left-1 rounded-ios-xs bg-black/50 px-1 text-ios-caption2 text-white/90 tabular-nums"
            >
              {formatFrequencyLabel(frequency)}
            </Text>
          </div>
        );
      })}
    </div>
  );
}
