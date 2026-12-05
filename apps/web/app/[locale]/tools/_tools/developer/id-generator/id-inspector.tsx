"use client";

import { Text } from "@workspace/ui/components/text";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { UuidVariant } from "./generate-ids";
import type { IdGeneratorMessageKey } from "./id-generator-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { getDateTimeFormat } from "../../../../../../lib/intl-cache";
import { inspectId } from "./generate-ids";

interface IdInspectorProps {
  locale: string;
  messages: ToolMessages<IdGeneratorMessageKey>;
}

const variantLabels = {
  rfc: "RFC 9562",
  ncs: "Reserved (NCS)",
  microsoft: "Reserved (Microsoft)",
  future: "Reserved (future)",
} as const satisfies Record<UuidVariant, IdGeneratorMessageKey>;

function formatTimestamp(timestamp: number, locale: string) {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return "—";
  return `${getDateTimeFormat(locale, { dateStyle: "medium", timeStyle: "medium" }).format(date)}\n${date.toISOString()}`;
}

/** Reads the version, variant, and creation time of a pasted UUID or ULID. */
export function IdInspector({ locale, messages }: IdInspectorProps) {
  const [input, setInput] = useState("");
  const inspection = input.trim() ? inspectId(input) : null;

  return (
    <IosListSection
      className="px-0"
      header={messages.Inspect}
      footer={
        input.trim() && !inspection ? (
          <Text as="span" role="alert" className="text-ios-red">
            {messages["This is not a UUID or ULID."]}
          </Text>
        ) : undefined
      }
    >
      <ToolTextInputRow
        label="ID"
        monospace
        value={input}
        placeholder={messages["Paste a UUID or ULID"]}
        onChange={setInput}
      />
      {inspection?.kind === "uuid" ? (
        <>
          <IosValueRow
            label={messages.Version}
            value={
              inspection.special === "nil"
                ? messages["Nil UUID"]
                : inspection.special === "max"
                  ? messages["Max UUID"]
                  : `UUID v${inspection.version}`
            }
          />
          <IosValueRow
            label={messages.Variant}
            value={messages[variantLabels[inspection.variant]]}
          />
          <IosValueRow
            label={messages["Canonical form"]}
            value={inspection.canonical}
            monospaceValue
          />
          {inspection.timestamp === null ? null : (
            <IosValueRow
              label={messages.Created}
              value={formatTimestamp(inspection.timestamp, locale)}
            />
          )}
        </>
      ) : null}
      {inspection?.kind === "ulid" ? (
        <>
          <IosValueRow label={messages.Version} value="ULID" />
          <IosValueRow
            label={messages["Canonical form"]}
            value={inspection.canonical}
            monospaceValue
          />
          <IosValueRow
            label={messages.Created}
            value={formatTimestamp(inspection.timestamp, locale)}
          />
        </>
      ) : null}
    </IosListSection>
  );
}
