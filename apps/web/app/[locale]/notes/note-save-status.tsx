import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";

import type { NotesMessages } from "./types";

import { iosStrongGlassClassName } from "../../../components/ios/ios-glass";

interface NoteSaveStatusProps {
  messages: NotesMessages;
  onRetry: () => void;
}

/**
 * Tells the user their latest changes only exist in memory and offers to write them again. It
 * floats above the bottom toolbar of whichever pane is showing, so it is seen on the folder and
 * note lists as well as in a note.
 */
export function NoteSaveStatus({ messages, onRetry }: NoteSaveStatusProps) {
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 z-30 flex translate-y-above-keyboard justify-center px-4 pb-safe-keyboard-min-3.5">
      <div
        role="alert"
        className={cn(
          "pointer-events-auto mb-15 flex items-center gap-2.5 rounded-full py-1.5 pr-1.5 pl-2.5",
          iosStrongGlassClassName,
        )}
      >
        <span
          aria-hidden="true"
          className="flex size-5 shrink-0 items-center justify-center rounded-full bg-ios-red text-ios-caption1 leading-none font-bold text-white"
        >
          !
        </span>
        <Text as="span" className="text-ios-footnote text-ios-label">
          {messages["Couldn’t save changes on this device."]}
        </Text>
        <button
          type="button"
          className="shrink-0 rounded-full px-2.5 py-1 text-ios-footnote font-semibold text-ios-tint outline-none hover:bg-ios-fill/40 focus-visible:bg-ios-fill active:opacity-60"
          onClick={onRetry}
        >
          {messages["Try Again"]}
        </button>
      </div>
    </div>
  );
}
