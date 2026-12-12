"use client";
import type * as React from "react";

import { LinkIcon } from "@workspace/icons/link-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { TimersMessageKey } from "./timers-messages";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { consumeResult } from "../../../../../../lib/consume-result";
import { copyText } from "../../../../../../lib/copy-text";
import { useLocalTimeZone } from "../shared/use-today";
import {
  listTimeZones,
  toLocalDateTimeValue,
  zonedDateTimeToEpoch,
} from "../world-clock/time-zone-math";
import { CountdownTiles } from "./countdown-tiles";

interface CountdownPanelProps {
  readonly locale: string;
  readonly messages: ToolMessages<TimersMessageKey>;
  readonly sharedTarget: string;
}

export function CountdownPanel({
  locale,
  messages,
  sharedTarget,
}: CountdownPanelProps): React.JSX.Element {
  const localTimeZone = useLocalTimeZone();
  const [zoneChoice, setZoneChoice] = useState<string | null>(null);
  const [targetText, setTargetText] = useState<string | null>(null);
  const [copiedAt, setCopiedAt] = useState(0);
  const timeZone = zoneChoice ?? localTimeZone;
  const sharedInstant = Date.parse(sharedTarget);
  const value =
    targetText ??
    (Number.isFinite(sharedInstant) ? toLocalDateTimeValue(timeZone, sharedInstant) : "");
  const target = value ? zonedDateTimeToEpoch(value, timeZone) : undefined;

  function copyShareLink() {
    if (target === undefined) return;
    const url = new URL(window.location.href);
    url.search = new URLSearchParams({ to: new Date(target).toISOString() }).toString();
    window.history.replaceState(window.history.state, "", url);
    void consumeResult(copyText(url.href), function confirmCopy(copied) {
      if (copied) setCopiedAt(Date.now());
    });
  }

  return (
    <>
      <IosListSection className="px-0">
        <ToolTextInputRow
          type="datetime-local"
          label={messages["Target date and time"]}
          value={value}
          onChange={setTargetText}
        />
        <ToolSelectRow
          label={messages["Time zone"]}
          value={timeZone}
          options={listTimeZones().map(function createOption(zone) {
            return { value: zone, label: zone.replaceAll("_", " ") };
          })}
          onChange={setZoneChoice}
        />
      </IosListSection>
      {target === undefined ? (
        <Text className="px-5 text-ios-footnote text-ios-secondary-label">
          {messages["Pick a date and time to count down to."]}
        </Text>
      ) : (
        <>
          <CountdownTiles locale={locale} messages={messages} target={target} />
          <div className="flex flex-col items-start gap-2">
            <button
              type="button"
              className={cn(iosChipButtonClassName, "gap-1.5 [&_svg]:size-4")}
              onClick={copyShareLink}
            >
              <LinkIcon aria-hidden="true" />
              <span aria-live="polite">
                {copiedAt ? messages["Link Copied"] : messages["Copy Link"]}
              </span>
            </button>
            <Text className="px-1 text-ios-footnote text-ios-secondary-label">
              {messages["The link holds only the target time."]}
            </Text>
          </div>
        </>
      )}
    </>
  );
}
