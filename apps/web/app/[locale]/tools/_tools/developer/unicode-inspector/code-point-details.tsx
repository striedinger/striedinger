"use client";
import type * as React from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { CodePointInfo } from "./unicode-info";
import type { UnicodeInspectorMessageKey } from "./unicode-inspector-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";
import { ToolCopyValueRow } from "../../../../../../components/tools/tool-copy-value-row";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { getDisplayNames } from "../../../../../../lib/intl-cache";
import { hasText } from "../../../../../../lib/values";
import { categoryLabels, flagLabels, warningFlags } from "./unicode-labels";

interface CodePointDetailsProps {
  readonly info: CodePointInfo;
  readonly locale: string;
  readonly messages: ToolMessages<UnicodeInspectorMessageKey>;
}

function formatUnits(units: readonly number[], width: number) {
  return units
    .map(function formatUnit(unit) {
      return unit.toString(16).toUpperCase().padStart(width, "0");
    })
    .join(" ");
}

export function CodePointDetails({
  info,
  locale,
  messages,
}: CodePointDetailsProps): React.JSX.Element {
  const scriptName = hasText(info.script)
    ? (getDisplayNames(locale, { type: "script" }).of(info.script) ?? info.script)
    : "—";
  const notes = info.flags.map(function describeFlag(flag) {
    return { text: messages[flagLabels[flag]], isWarning: warningFlags.has(flag) };
  });
  if (info.confusableWith !== null) {
    notes.push({
      text: formatMessage(messages["Looks like “{text}”"], { text: info.confusableWith }),
      isWarning: true,
    });
  }
  const copyProps = { copyLabel: messages.Copy, copiedLabel: messages.Copied };

  return (
    <IosListSection className="px-0" header={`${info.notation} ${info.category}`}>
      <ToolCopyValueRow label={messages.Character} value={info.character} {...copyProps} />
      <IosValueRow
        label={messages.Category}
        value={`${messages[categoryLabels[info.category]]} (${info.category})`}
      />
      <IosValueRow label={messages.Script} value={scriptName} />
      <IosValueRow label={messages.Block} value={info.block ?? "—"} />
      {notes.map(function renderNote(note: { readonly text: string; readonly isWarning: boolean }) {
        return (
          <IosValueRow
            key={note.text}
            label={messages.Notes}
            value={note.text}
            status={note.isWarning ? "warning" : undefined}
          />
        );
      })}
      <ToolCopyValueRow
        label={messages["UTF-8"]}
        value={formatUnits(info.utf8, 2)}
        monospace
        {...copyProps}
      />
      <ToolCopyValueRow
        label={messages["UTF-16"]}
        value={formatUnits(info.utf16, 4)}
        monospace
        {...copyProps}
      />
      <ToolCopyValueRow label="HTML" value={info.escapes.html} monospace {...copyProps} />
      <ToolCopyValueRow
        label="JavaScript"
        value={info.escapes.javascript}
        monospace
        {...copyProps}
      />
      <ToolCopyValueRow label="CSS" value={info.escapes.css} monospace {...copyProps} />
      <ToolCopyValueRow
        label={messages["URL encoding"]}
        value={info.escapes.url}
        monospace
        {...copyProps}
      />
    </IosListSection>
  );
}
