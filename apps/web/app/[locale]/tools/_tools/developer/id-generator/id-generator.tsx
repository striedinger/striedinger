"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useEffectEvent, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { IdGeneratorMessageKey } from "./id-generator-messages";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolCopyButton } from "../../../../../../components/tools/tool-copy-button";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";
import { downloadBlob } from "../../../../../../lib/download-blob";
import { ownKeys } from "../../../../../../lib/values";
import { IdInspector } from "./id-inspector";
import {
  generateIds,
  idKindLabels,
  idKinds,
  nanoIdAlphabets,
  readAlphabet,
  type IdSettings,
  type NanoIdAlphabet,
} from "./id-kinds";

interface IdGeneratorProps {
  readonly locale: string;
  readonly messages: ToolMessages<IdGeneratorMessageKey>;
}

const alphabetLabels = {
  "url-safe": "URL-safe (A–Z, a–z, 0–9, _ -)",
  alphanumeric: "Letters and digits",
  "lowercase-alphanumeric": "Lowercase letters and digits",
  digits: "Digits",
  hex: "Hexadecimal",
  "no-look-alikes": "No look-alike characters",
  custom: "Custom",
} as const satisfies Record<NanoIdAlphabet, IdGeneratorMessageKey>;

const alphabetOptions: NanoIdAlphabet[] = [...ownKeys(nanoIdAlphabets), "custom"];

const defaultSettings: IdSettings = {
  count: 5,
  customAlphabet: "abcdef0123456789",
  kind: "uuid-v4",
  lowercaseUlid: false,
  nanoIdAlphabet: "url-safe",
  nanoIdSize: 21,
  uuidFormat: { braces: false, hyphens: true, uppercase: false },
};

export function IdGenerator({ locale, messages }: IdGeneratorProps): React.JSX.Element {
  const [settings, setSettings] = useState(defaultSettings);
  const [ids, setIds] = useState<string[]>([]);
  const output = ids.join("\n");
  const alphabet = readAlphabet(settings);
  const isUuid = settings.kind === "uuid-v4" || settings.kind === "uuid-v7";

  function update(nextSettings: IdSettings) {
    setSettings(nextSettings);
    setIds(generateIds(nextSettings, Date.now()));
  }

  const generateFirstBatch = useEffectEvent(function generateFirstBatch() {
    setIds(generateIds(settings, Date.now()));
  });

  useEffect(function generateAfterHydration() {
    const timeoutId = window.setTimeout(generateFirstBatch, 0);
    return function cancelFirstBatch() {
      window.clearTimeout(timeoutId);
    };
  }, []);

  return (
    <>
      <IosSegmentedControl
        label={messages.Type}
        value={settings.kind}
        options={idKinds.map(function createOption(kind) {
          return { value: kind, label: idKindLabels[kind] };
        })}
        onChange={function selectKind(kind) {
          update({ ...settings, kind });
        }}
      />
      <IosListSection className="px-0" header={messages.Options}>
        <ToolNumberRow
          label={messages["How many"]}
          min={1}
          max={1_000}
          step={1}
          value={settings.count}
          onChange={function updateCount(count) {
            update({ ...settings, count: Number.isNaN(count) ? 1 : Math.min(1_000, count) });
          }}
        />
        {isUuid ? (
          <>
            <IosSwitchRow
              label={messages.Uppercase}
              checked={settings.uuidFormat.uppercase}
              onCheckedChange={function updateUppercase(uppercase) {
                update({ ...settings, uuidFormat: { ...settings.uuidFormat, uppercase } });
              }}
            />
            <IosSwitchRow
              label={messages.Hyphens}
              checked={settings.uuidFormat.hyphens}
              onCheckedChange={function updateHyphens(hyphens) {
                update({ ...settings, uuidFormat: { ...settings.uuidFormat, hyphens } });
              }}
            />
            <IosSwitchRow
              label={messages.Braces}
              checked={settings.uuidFormat.braces}
              onCheckedChange={function updateBraces(braces) {
                update({ ...settings, uuidFormat: { ...settings.uuidFormat, braces } });
              }}
            />
          </>
        ) : null}
        {settings.kind === "ulid" ? (
          <IosSwitchRow
            label={messages.Lowercase}
            checked={settings.lowercaseUlid}
            onCheckedChange={function updateLowercase(lowercaseUlid) {
              update({ ...settings, lowercaseUlid });
            }}
          />
        ) : null}
        {settings.kind === "nanoid" ? (
          <>
            <ToolNumberRow
              label={messages.Size}
              min={2}
              max={256}
              step={1}
              value={settings.nanoIdSize}
              onChange={function updateSize(size) {
                update({
                  ...settings,
                  nanoIdSize: Number.isNaN(size)
                    ? 21
                    : Math.min(256, Math.max(2, Math.trunc(size))),
                });
              }}
            />
            <ToolSelectRow
              label={messages.Alphabet}
              value={settings.nanoIdAlphabet}
              options={alphabetOptions.map(function createOption(value) {
                return { value, label: messages[alphabetLabels[value]] };
              })}
              onChange={function selectAlphabet(nanoIdAlphabet) {
                update({ ...settings, nanoIdAlphabet });
              }}
            />
            {settings.nanoIdAlphabet === "custom" ? (
              <ToolTextInputRow
                label={messages["Custom alphabet"]}
                monospace
                value={settings.customAlphabet}
                onChange={function updateAlphabet(customAlphabet) {
                  update({ ...settings, customAlphabet });
                }}
              />
            ) : null}
          </>
        ) : null}
      </IosListSection>
      {settings.kind === "nanoid" ? (
        <Text
          className={cn(
            "-mt-4 px-5 text-ios-footnote",
            alphabet ? "text-ios-secondary-label" : "text-ios-red",
          )}
          role={alphabet ? undefined : "alert"}
        >
          {alphabet
            ? formatMessage(messages["{count} characters, about {bits} bits of randomness"], {
                count: alphabet.length,
                bits: Math.floor(settings.nanoIdSize * Math.log2(alphabet.length)),
              })
            : messages["The alphabet needs 2 to 256 different characters."]}
        </Text>
      ) : null}
      <ToolTextPane
        heading={messages.IDs}
        value={output}
        monospace
        size={ids.length > 10 ? "lg" : "md"}
        action={
          <span className="flex items-center gap-2">
            <button
              type="button"
              className={iosChipButtonClassName}
              onClick={function regenerate() {
                update(settings);
              }}
            >
              {messages.Regenerate}
            </button>
            <ToolCopyButton label={messages.Copy} copiedLabel={messages.Copied} value={output} />
          </span>
        }
        footer={
          <>
            <Text className="text-ios-footnote text-ios-secondary-label">
              {
                messages[
                  "Generated with crypto.getRandomValues. UUID v7 and ULID values sort by creation time."
                ]
              }
            </Text>
            <button
              type="button"
              disabled={!output}
              className={cn(iosChipButtonClassName, "self-start")}
              onClick={function downloadIds() {
                downloadBlob(new Blob([`${output}\n`], { type: "text/plain" }), "ids.txt");
              }}
            >
              {messages.Download}
            </button>
          </>
        }
      />
      <IdInspector locale={locale} messages={messages} />
    </>
  );
}
