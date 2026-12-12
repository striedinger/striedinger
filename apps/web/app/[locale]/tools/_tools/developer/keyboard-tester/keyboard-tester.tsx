"use client";
import type * as React from "react";
import type { KeyboardEvent as ReactKeyboardEvent } from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useId, useRef, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { KeyEventSnapshot, KeyLocation, ShortcutPlatform } from "./key-events";
import type { KeyboardTesterMessageKey } from "./keyboard-tester-messages";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosGroupedPane } from "../../../../../../components/ios/ios-grouped-pane";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { AnsiKeyboard } from "./ansi-keyboard";
import { describeKeyValue, formatShortcut, getKeyLocation, snapshotKeyEvent } from "./key-events";

interface KeyboardTesterProps {
  readonly messages: ToolMessages<KeyboardTesterMessageKey>;
}

interface LoggedKeyEvent {
  readonly id: number;
  readonly shortcut: string;
  readonly snapshot: KeyEventSnapshot;
}

const maximumLogEntries = 40;

const locationKeys: Readonly<Record<KeyLocation, KeyboardTesterMessageKey>> = {
  standard: "Standard",
  left: "Left",
  right: "Right",
  numpad: "Numpad",
};

function getShortcutPlatform(): ShortcutPlatform {
  return /Mac|iPhone|iPad|iPod/u.test(navigator.platform || navigator.userAgent) ? "mac" : "other";
}

function getModifierNames(snapshot: KeyEventSnapshot) {
  return [
    snapshot.ctrlKey ? "Control" : "",
    snapshot.altKey ? "Alt" : "",
    snapshot.shiftKey ? "Shift" : "",
    snapshot.metaKey ? "Meta" : "",
  ].filter(Boolean);
}

function withoutCode(codes: readonly string[], code: string) {
  return codes.filter(function keepOthers(other) {
    return other !== code;
  });
}

export function KeyboardTester({ messages }: KeyboardTesterProps): React.JSX.Element {
  const logHeadingId = useId();
  const [log, setLog] = useState<LoggedKeyEvent[]>([]);
  const nextEntryIdRef = useRef(0);
  const [pressedCodes, setPressedCodes] = useState<readonly string[]>([]);
  const [seenCodes, setSeenCodes] = useState<readonly string[]>([]);
  const latest = log[0];

  function yesOrNo(value: boolean) {
    return value ? messages.Yes : messages.No;
  }

  function recordEvent<EventType extends ReactKeyboardEvent<HTMLButtonElement>>(
    event: Readonly<EventType>,
  ) {
    const isFocusMove = event.key === "Tab" && !event.ctrlKey && !event.altKey && !event.metaKey;
    if (!isFocusMove) event.preventDefault();
    const snapshot = snapshotKeyEvent(event.nativeEvent);
    const entry = {
      id: nextEntryIdRef.current,
      shortcut: formatShortcut(snapshot, getShortcutPlatform()),
      snapshot,
    };
    nextEntryIdRef.current += 1;
    setLog(function addEntry<Item extends LoggedKeyEvent>(current: readonly Readonly<Item>[]) {
      return [entry, ...current].slice(0, maximumLogEntries);
    });
    if (!snapshot.code) return;
    if (snapshot.type === "keydown") {
      setPressedCodes(function addPressed(current: readonly string[]) {
        return current.includes(snapshot.code) ? current : [...current, snapshot.code];
      });
      setSeenCodes(function addSeen(current: readonly string[]) {
        return current.includes(snapshot.code) ? current : [...current, snapshot.code];
      });
    } else {
      setPressedCodes(function removePressed(current: readonly string[]) {
        return withoutCode(current, snapshot.code);
      });
    }
  }

  return (
    <>
      <div className="flex flex-col gap-1.5">
        <button
          type="button"

          aria-label={messages["Keyboard capture area"]}
          aria-describedby={`${logHeadingId}-hint`}

          className="flex min-h-36 cursor-text flex-col items-center justify-center gap-2 rounded-ios-xl bg-ios-grouped-cell p-6 text-center outline-none focus:ring-2 focus:ring-ios-tint/40 focus-visible:ring-2 focus-visible:ring-ios-tint/50"
          onKeyDown={recordEvent}
          onKeyUp={recordEvent}
          onBlur={function releaseKeys() {
            setPressedCodes([]);
          }}
        >
          <Text
            family="mono"
            className={cn(
              "text-ios-large-title font-semibold break-all",
              latest ? "text-ios-label" : "text-ios-tertiary-label",
            )}
          >
            {latest
              ? latest.shortcut || describeKeyValue(latest.snapshot.key)
              : messages["Press any key"]}
          </Text>
          <Text className="text-ios-subheadline text-ios-secondary-label">
            {messages["Click here, then press keys."]}
          </Text>
        </button>
        <Text
          id={`${logHeadingId}-hint`}
          className="px-5 text-ios-footnote text-ios-secondary-label"
        >
          {
            messages[
              "Tab moves focus out of the area. Some browser and system shortcuts cannot be captured."
            ]
          }
        </Text>
      </div>
      {latest ? (
        <IosListSection
          className="px-0"
          header={messages["Last event"]}
          footer={messages["keyCode and which are deprecated; use key and code in new code."]}
        >
          <IosValueRow label="type" value={latest.snapshot.type} monospaceLabel monospaceValue />
          <IosValueRow
            label={`${messages.Key} (key)`}
            value={describeKeyValue(latest.snapshot.key)}
            monospaceValue
          />
          <IosValueRow
            label={`${messages.Code} (code)`}
            value={latest.snapshot.code || "—"}
            monospaceValue
          />
          <IosValueRow
            label="keyCode / which"
            value={`${latest.snapshot.keyCode} / ${latest.snapshot.which}`}
            monospaceLabel
            monospaceValue
          />
          <IosValueRow
            label={messages.Location}
            value={`${messages[locationKeys[getKeyLocation(latest.snapshot.location)]]} (${latest.snapshot.location})`}
          />
          <IosValueRow
            label={messages.Modifiers}
            value={getModifierNames(latest.snapshot).join(" + ") || messages.None}
          />
          <IosValueRow label={messages.Repeat} value={yesOrNo(latest.snapshot.repeat)} />
          <IosValueRow label={messages.Composing} value={yesOrNo(latest.snapshot.isComposing)} />
          <IosValueRow label={messages.Shortcut} value={latest.shortcut || "—"} monospaceValue />
        </IosListSection>
      ) : null}
      <IosGroupedPane
        heading={messages.Keyboard}
        headingId={`${logHeadingId}-keyboard`}
        footer={formatMessage(messages["Keys pressed so far: {count}"], {
          count: seenCodes.length,
        })}
        action={
          <button
            type="button"
            disabled={seenCodes.length === 0}
            className={iosChipButtonClassName}
            onClick={function resetSeen() {
              setSeenCodes([]);
            }}
          >
            {messages.Reset}
          </button>
        }
      >
        <AnsiKeyboard pressedCodes={pressedCodes} seenCodes={seenCodes} />
      </IosGroupedPane>
      <IosGroupedPane
        heading={messages["Event log"]}
        headingId={logHeadingId}
        action={
          <button
            type="button"
            disabled={log.length === 0}
            className={iosChipButtonClassName}
            onClick={function clearLog() {
              setLog([]);
            }}
          >
            {messages.Clear}
          </button>
        }
      >
        {log.length === 0 ? (
          <Text className="rounded-ios-xl bg-ios-grouped-cell px-4 py-3 text-ios-subheadline text-ios-secondary-label">
            {messages["No events yet."]}
          </Text>
        ) : (
          <ol className="m-0 flex max-h-80 list-none flex-col overflow-y-auto rounded-ios-xl bg-ios-grouped-cell p-0">
            {log.map(function renderEntry(entry) {
              return (
                <li
                  key={entry.id}
                  className="grid grid-cols-[5rem_1fr_1fr_auto] items-center gap-3 border-b border-ios-separator/50 px-4 py-2 font-mono text-ios-footnote last:border-b-0"
                >
                  <span
                    className={
                      entry.snapshot.type === "keydown"
                        ? "text-ios-tint"
                        : "text-ios-secondary-label"
                    }
                  >
                    {entry.snapshot.type}
                  </span>
                  <span className="truncate text-ios-label">
                    {describeKeyValue(entry.snapshot.key)}
                  </span>
                  <span className="truncate text-ios-secondary-label">{entry.snapshot.code}</span>
                  <span className="text-ios-secondary-label">
                    {entry.snapshot.repeat ? "↻ " : ""}
                    {entry.shortcut}
                  </span>
                </li>
              );
            })}
          </ol>
        )}
      </IosGroupedPane>
      <Text className="px-5 text-ios-footnote text-ios-secondary-label">
        {messages["Everything runs on this device. Nothing is uploaded."]}
      </Text>
    </>
  );
}
