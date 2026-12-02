import { Text } from "@workspace/ui/components/text";

import type { FrequencyScale } from "./spectrogram-scale";

import { axisFrequencies, formatFrequencyLabel, frequencyToPosition } from "./spectrogram-scale";

interface FrequencyAxisProps {
  nyquist: number;
  scale: FrequencyScale;
}

/** Hertz labels with faint grid lines over the left edge of a spectrogram. */
export function FrequencyAxis({ nyquist, scale }: FrequencyAxisProps) {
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
