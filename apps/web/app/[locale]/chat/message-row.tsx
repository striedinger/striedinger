import type * as React from "react";
import type { ReactNode } from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";

import type { MessagePlacement } from "./message-grouping";
import type { ChatLabels, VisibleChatMessage } from "./types";

import { getDateTimeFormat } from "../../../lib/intl-cache";

interface MessageRowProps {
  readonly labels: ChatLabels;
  readonly locale: string;
  readonly message: VisibleChatMessage;
  readonly placement: MessagePlacement;
  readonly translation?: ReactNode;
}

const timestampFormatOptions: Intl.DateTimeFormatOptions = { hour: "numeric", minute: "2-digit" };

export function MessageRow<Props extends MessageRowProps>({
  labels,
  locale,
  message,
  placement,
  translation,
}: Readonly<Props>): React.JSX.Element {
  const sentAt = new Date(message.sentAt);
  const showsSenderName = !message.isOwn && !placement.continuesGroup;

  return (
    <li
      className={cn(
        "flex flex-col",
        message.isOwn ? "items-end" : "items-start",
        placement.continuesGroup ? "pt-0.5" : "pt-2",
      )}
    >
      {placement.showsTimestamp ? (
        <Text
          as="time"
          dateTime={sentAt.toISOString()}
          className="self-center pt-2 pb-1 text-ios-caption2 font-medium text-ios-secondary-label"
        >
          {getDateTimeFormat(locale, timestampFormatOptions).format(sentAt)}
        </Text>
      ) : null}
      <Text
        as="span"
        className={
          showsSenderName ? "px-3 pb-0.5 text-ios-caption2 text-ios-secondary-label" : "sr-only"
        }
      >
        {describeSender(labels, message)}
      </Text>
      <Text
        className={cn(
          "max-w-[min(75%,30rem)] rounded-ios-lg px-3 py-1.75 text-ios-body break-words whitespace-pre-wrap",
          message.isOwn ? "bg-ios-tint text-white" : "bg-ios-secondary-fill text-ios-label",
          message.isOwn
            ? [
                placement.continuesGroup && "rounded-tr-[6px]",
                placement.continuesIntoNext && "rounded-br-[6px]",
              ]
            : [
                placement.continuesGroup && "rounded-tl-[6px]",
                placement.continuesIntoNext && "rounded-bl-[6px]",
              ],
        )}
      >
        {message.text}
      </Text>
      {translation}
    </li>
  );
}

function describeSender(labels: ChatLabels, message: VisibleChatMessage) {
  if (message.isOwn) return labels.you;
  if (message.relayedBy === undefined) return message.author;
  const { author, relayedBy } = message;
  return labels.relayedVia.replaceAll(/\{(?:name|peer)\}/gu, function insertName(placeholder) {
    return placeholder === "{name}" ? author : relayedBy;
  });
}
