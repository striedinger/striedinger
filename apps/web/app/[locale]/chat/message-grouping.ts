import type { VisibleChatMessage } from "./types";

const timestampGapMilliseconds = 15 * 60 * 1_000;

export interface MessagePlacement {
  readonly continuesGroup: boolean;
  readonly continuesIntoNext: boolean;
  readonly showsTimestamp: boolean;
}

export function getMessagePlacement(
  messages: readonly VisibleChatMessage[],
  index: number,
): MessagePlacement {
  const message = messages[index];
  if (message === undefined) throw new RangeError(`No message at index ${index}`);
  const previous = messages[index - 1];
  const next = messages[index + 1];
  const showsTimestamp = !previous || isAfterPause(previous, message);

  return {
    continuesGroup: !!previous && !showsTimestamp && isSameSender(previous, message),
    continuesIntoNext: !!next && !isAfterPause(message, next) && isSameSender(message, next),
    showsTimestamp,
  };
}

function isAfterPause(earlier: VisibleChatMessage, later: VisibleChatMessage) {
  return later.sentAt - earlier.sentAt > timestampGapMilliseconds;
}

function isSameSender(first: VisibleChatMessage, second: VisibleChatMessage) {
  return first.isOwn === second.isOwn && first.senderId === second.senderId;
}
