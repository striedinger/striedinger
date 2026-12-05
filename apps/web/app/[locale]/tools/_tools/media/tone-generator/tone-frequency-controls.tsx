"use client";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { ToneGeneratorMessageKey } from "./tone-generator-messages";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { frequencyToNote, midiNoteLabel } from "../shared/note-names";
import {
  frequencyToSlider,
  maximumFrequency,
  midiNoteFrequency,
  minimumFrequency,
  sliderToFrequency,
} from "./tone-signals";

interface ToneFrequencyControlsProps {
  frequency: number;
  messages: ToolMessages<ToneGeneratorMessageKey>;
  onChange: (frequency: number) => void;
}

const sliderSteps = 1000;
const naturalNoteOffsets = [0, 2, 4, 5, 7, 9, 11] as const;

function formatFrequency(frequency: number) {
  return `${frequency < 100 ? frequency.toFixed(1) : Math.round(frequency)} Hz`;
}

/** A large frequency readout with a logarithmic slider, an exact field, and note buttons. */
export function ToneFrequencyControls({
  frequency,
  messages,
  onChange,
}: ToneFrequencyControlsProps) {
  const [octave, setOctave] = useState(4);
  const note = frequencyToNote(frequency);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col items-center gap-1 py-2" aria-live="polite">
        <Text className="text-ios-large-title font-bold text-ios-label tabular-nums">
          {formatFrequency(frequency)}
        </Text>
        {note ? (
          <Text className="text-ios-subheadline text-ios-secondary-label tabular-nums">
            {note.label} {note.cents >= 0 ? "+" : ""}
            {note.cents}¢
          </Text>
        ) : null}
      </div>
      <IosListSection className="px-0">
        <ToolSliderRow
          label={messages.Frequency}
          min={0}
          max={sliderSteps}
          value={Math.round(frequencyToSlider(frequency) * sliderSteps)}
          formatValue={function formatPosition(position) {
            return formatFrequency(sliderToFrequency(position / sliderSteps));
          }}
          onChange={function changePosition(position) {
            const next = sliderToFrequency(position / sliderSteps);
            onChange(next < 100 ? Math.round(next * 10) / 10 : Math.round(next));
          }}
        />
        <ToolNumberRow
          label={messages.Frequency}
          min={minimumFrequency}
          max={maximumFrequency}
          unit="Hz"
          value={frequency}
          onChange={function changeExact(value) {
            if (Number.isFinite(value)) {
              onChange(Math.min(maximumFrequency, Math.max(minimumFrequency, value)));
            }
          }}
        />
      </IosListSection>
      <div
        role="group"
        aria-label={messages.Notes}
        className="flex flex-wrap items-center gap-2 px-4"
      >
        <button
          type="button"
          aria-label={messages["Octave Down"]}
          disabled={octave <= 0}
          className={iosChipButtonClassName}
          onClick={function lowerOctave() {
            setOctave(octave - 1);
          }}
        >
          −8va
        </button>
        {naturalNoteOffsets.map(function renderNote(offset) {
          const midi = 12 * (octave + 1) + offset;
          const noteFrequency = midiNoteFrequency(midi);
          const isCurrent = note?.midi === midi && Math.abs(note.cents) < 1;
          return (
            <button
              key={offset}
              type="button"
              aria-pressed={isCurrent}
              className={cn(iosChipButtonClassName, isCurrent && "bg-ios-tint text-white")}
              onClick={function selectNote() {
                onChange(Math.round(noteFrequency * 100) / 100);
              }}
            >
              {midiNoteLabel(midi)}
            </button>
          );
        })}
        <button
          type="button"
          aria-label={messages["Octave Up"]}
          disabled={octave >= 8}
          className={iosChipButtonClassName}
          onClick={function raiseOctave() {
            setOctave(octave + 1);
          }}
        >
          +8va
        </button>
      </div>
    </div>
  );
}
