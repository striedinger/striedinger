import type * as React from "react";

import { cn } from "@workspace/ui/lib/utils";

import type { GridlockLabels } from "./types";

import { iosFilledButtonClassName } from "../../../components/ios/ios-button-styles";
import { iosStrongGlassClassName } from "../../../components/ios/ios-glass";
import { ToggleRow } from "./toggle-row";

interface PauseMenuProps {
  readonly help: string;
  readonly labels: GridlockLabels;
  readonly muted: boolean;
  readonly onLeave: () => void;
  readonly onResume: () => void;
  readonly onToggleMute: () => void;
}

export function PauseMenu({
  help,
  labels,
  muted,
  onLeave,
  onResume,
  onToggleMute,
}: PauseMenuProps): React.JSX.Element {
  return (
    <div className="absolute inset-0 flex items-center justify-center bg-black/45 p-4">
      <dialog
        open
        aria-labelledby="gridlock-pause-title"
        className={cn(
          iosStrongGlassClassName,
          "static m-0 flex w-full max-w-sm flex-col gap-4 rounded-ios-2xl p-5 text-ios-label",
        )}
      >
        <h2 id="gridlock-pause-title" className="text-ios-title2 font-bold">
          {labels.paused}
        </h2>
        <p className="text-ios-footnote text-ios-secondary-label">{help}</p>
        <ToggleRow checked={!muted} label={labels.sound} onToggle={onToggleMute} tone="light" />
        <button type="button" autoFocus className={iosFilledButtonClassName} onClick={onResume}>
          {labels.resume}
        </button>
        <button
          type="button"
          className="flex h-12.5 items-center justify-center rounded-full bg-ios-fill px-6 text-ios-body font-semibold text-ios-red active:opacity-70"
          onClick={onLeave}
        >
          {labels.leave}
        </button>
      </dialog>
    </div>
  );
}
