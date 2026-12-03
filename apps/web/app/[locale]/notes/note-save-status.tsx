import { Text } from "@workspace/ui/components/text";

import type { NotesMessages } from "./types";

interface NoteSaveStatusProps {
  messages: NotesMessages;
  onRetry: () => void;
}

/** Tells the user their latest changes only exist in memory and offers to write them again. */
export function NoteSaveStatus({ messages, onRetry }: NoteSaveStatusProps) {
  return (
    <div
      role="alert"
      className="mx-4 mb-3 flex shrink-0 items-center gap-2.5 self-center rounded-full bg-ios-red/12 py-1.5 pr-1.5 pl-2.5"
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
  );
}
