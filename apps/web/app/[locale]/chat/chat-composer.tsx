"use client";
import type * as React from "react";

import { ArrowUpIcon } from "@workspace/icons/arrow-up-icon";
import { cn } from "@workspace/ui/lib/utils";
import { useState, type SubmitEvent, type KeyboardEvent, type PointerEvent } from "react";

import type { ChatLabels } from "./types";

import { iosGlassClassName } from "../../../components/ios/ios-glass";
import { iosBottomScrollEdgeClassName } from "../../../components/ios/ios-scroll-edge";

interface ChatComposerProps {
  readonly disabled: boolean;
  readonly labels: ChatLabels;
  readonly onSend: (text: string) => Promise<boolean>;
}

const maximumMessageLength = 2_000;

export function ChatComposer({ disabled, labels, onSend }: ChatComposerProps): React.JSX.Element {
  const [draft, setDraft] = useState("");
  const canSend = !disabled && draft.trim().length > 0;

  function handleSubmit<EventType extends SubmitEvent<HTMLFormElement>>(
    event: Readonly<EventType>,
  ) {
    event.preventDefault();
    if (!canSend) return;
    void sendDraft();
  }

  async function sendDraft() {
    try {
      if (await onSend(draft)) setDraft("");
    } catch {}
  }

  return (
    <form
      className={cn(
        "pointer-events-none absolute inset-x-0 bottom-0 z-20 flex translate-y-above-keyboard px-[max(1rem,calc((100%-var(--ios-content-width,100%))/2+1rem))] pt-6 pb-safe-keyboard-min-3.5 [&>*]:pointer-events-auto",
        iosBottomScrollEdgeClassName,
      )}
      onSubmit={handleSubmit}
    >
      <div
        className={cn(
          "flex min-h-11 w-full items-end gap-2 rounded-ios-xl py-1 pr-1 pl-4",
          iosGlassClassName,
        )}
      >
        <label htmlFor="chat-message" className="sr-only">
          {labels.message}
        </label>
        <textarea
          id="chat-message"
          rows={1}
          value={draft}
          onChange={function updateDraft<EventType extends React.ChangeEvent<HTMLTextAreaElement>>(
            event: Readonly<EventType>,
          ) {
            setDraft(event.currentTarget.value.slice(0, maximumMessageLength));
          }}
          onKeyDown={sendOnEnter}
          placeholder={disabled ? labels.connectToChat : labels.messageNearby}
          autoComplete="off"
          disabled={disabled}
          maxLength={maximumMessageLength}
          enterKeyHint="send"
          className="field-sizing-content max-h-32 min-h-9 min-w-0 flex-1 resize-none bg-transparent py-1.75 text-ios-body text-ios-label outline-none placeholder:text-ios-secondary-label disabled:cursor-not-allowed"
        />
        <button
          type="submit"
          aria-label={labels.send}
          disabled={!canSend}
          onPointerDown={keepFieldFocused}
          className="flex size-9 shrink-0 items-center justify-center rounded-full bg-ios-tint text-white transition-[transform,background-color,color] duration-150 outline-none focus-visible:ring-2 focus-visible:ring-ios-tint/60 active:scale-90 disabled:bg-ios-fill disabled:text-ios-tertiary-label disabled:active:scale-100 motion-reduce:transition-none"
        >
          <ArrowUpIcon className="size-5" strokeWidth={2.6} />
        </button>
      </div>
    </form>
  );
}

function sendOnEnter<EventType extends KeyboardEvent<HTMLTextAreaElement>>(
  event: Readonly<EventType>,
) {
  if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
  event.preventDefault();
  event.currentTarget.form?.requestSubmit();
}

function keepFieldFocused<EventType extends PointerEvent<HTMLButtonElement>>(
  event: Readonly<EventType>,
) {
  event.preventDefault();
}
