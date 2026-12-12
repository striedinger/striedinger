"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { lazy, Suspense, useEffect, useRef, type ReactNode, type UIEvent } from "react";

import type { ChatLabels, VisibleChatMessage } from "./types";

import { translationProbe } from "../../../lib/on-device-ai/translation-probe";
import { useOnDeviceAi } from "../../../lib/on-device-ai/use-on-device-ai";
import { getMessagePlacement } from "./message-grouping";
import { MessageRow } from "./message-row";

const MessageTranslation = lazy(async function importMessageTranslation() {
  const loaded = await import("./message-translation");
  return { default: loaded.MessageTranslation };
});

interface MessageListProps {
  readonly emptyDescription: string;
  readonly header: ReactNode;
  readonly labels: ChatLabels;
  readonly locale: string;
  readonly messages: readonly VisibleChatMessage[];
}

export function MessageList<Props extends MessageListProps>({
  emptyDescription,
  header,
  labels,
  locale,
  messages,
}: Readonly<Props>): React.JSX.Element {
  const scrollRef = useRef<HTMLDivElement>(null);
  const shouldFollowMessages = useRef(true);
  const canTranslate = useOnDeviceAi(translationProbe);

  useEffect(
    function revealLatestMessage() {
      if (messages.length === 0) return;
      const scroller = scrollRef.current;
      if (scroller && shouldFollowMessages.current)
        scroller.scrollTo({ top: scroller.scrollHeight });
    },
    [messages],
  );

  useEffect(function followLatestMessageWhenResized(): (() => void) | undefined {
    const scroller = scrollRef.current;
    if (!scroller || typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(function revealLatestMessageAfterResize() {
      if (shouldFollowMessages.current) scroller.scrollTo({ top: scroller.scrollHeight });
    });
    observer.observe(scroller);
    return function stopFollowingResize() {
      observer.disconnect();
    };
  }, []);

  function updateFollowPreference<EventType extends UIEvent<HTMLDivElement>>(
    event: Readonly<EventType>,
  ) {
    const scroller = event.currentTarget;
    shouldFollowMessages.current =
      scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 80;
  }

  return (
    <div
      ref={scrollRef}
      data-ios-scroll
      className="absolute inset-x-0 top-0 bottom-(--keyboard-inset,0px) flex flex-col overflow-x-hidden overflow-y-auto overscroll-contain pb-[calc(max(calc(env(safe-area-inset-bottom)-var(--keyboard-inset,0px)),10px)+3.75rem)]"
      onScroll={updateFollowPreference}
    >
      {header}
      {messages.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-1 px-10 text-center">
          <Text className="text-ios-body font-semibold text-ios-label">{labels.noMessages}</Text>
          <Text className="text-ios-subheadline text-ios-secondary-label">{emptyDescription}</Text>
        </div>
      ) : null}
      <ol
        className="m-0 mx-auto flex w-full max-w-(--ios-content-width) list-none flex-col px-4 py-0"
        aria-label={labels.messages}
        aria-relevant="additions"
        role="log"
      >
        {messages.map(function renderMessage(message, index) {
          return (
            <MessageRow
              key={message.id}
              labels={labels}
              locale={locale}
              message={message}
              placement={getMessagePlacement(messages, index)}
              translation={
                canTranslate && !message.isOwn ? (
                  <Suspense fallback={null}>
                    <MessageTranslation labels={labels} locale={locale} text={message.text} />
                  </Suspense>
                ) : null
              }
            />
          );
        })}
      </ol>
    </div>
  );
}
