import type * as React from "react";

import { useCallback, useState } from "react";

export function usePreviewCaptions(source: Blob | undefined, label: string, separate = false) {
  const [selected, setSelected] = useState<{ readonly source: Blob; readonly file: File }>();
  const [caption, setCaption] = useState("");
  const file = selected?.source === source ? selected?.file : undefined;
  const attach = useCallback(
    function attachCaptions<TrackType extends HTMLTrackElement>(
      track: Readonly<TrackType> | null,
    ): (() => void) | undefined {
      if (!track || !file) return undefined;
      const url = URL.createObjectURL(file);
      track.setAttribute("src", url);
      const textTrack = track.track;
      textTrack.mode = separate ? "hidden" : "showing";
      function update() {
        const cues = Array.from(textTrack.activeCues ?? []);
        setCaption(
          cues
            .map(function readCue<CueType extends TextTrackCue>(cue: Readonly<CueType>) {
              return cue instanceof VTTCue ? cue.text : "";
            })
            .join("\n"),
        );
      }
      if (separate) textTrack.addEventListener("cuechange", update);
      return function release() {
        textTrack.removeEventListener("cuechange", update);
        track.removeAttribute("src");
        URL.revokeObjectURL(url);
      };
    },
    [file, separate],
  );
  const picker = (
    <div className="mx-4 text-ios-footnote text-ios-secondary-label">
      {separate && file ? (
        <output className="block text-center whitespace-pre-line">{caption}</output>
      ) : null}
      <label className="cursor-pointer focus-within:ring-2 focus-within:ring-ios-tint">
        {file?.name ?? "CC · WebVTT"}
        <input
          type="file"
          className="sr-only"
          aria-label={label + " · CC · WebVTT"}
          accept=".vtt,text/vtt"
          onChange={function select<EventType extends React.ChangeEvent<HTMLInputElement>>(
            event: Readonly<EventType>,
          ) {
            const next = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            setCaption("");
            setSelected(next && source ? { file: next, source } : undefined);
          }}
        />
      </label>
      {file ? (
        <button
          className="ml-3"
          type="button"
          aria-label={"× " + file.name}
          onClick={function remove() {
            setSelected(undefined);
            setCaption("");
          }}
        >
          ×
        </button>
      ) : null}
    </div>
  ) satisfies React.JSX.Element;
  return { attach, picker, file };
}
