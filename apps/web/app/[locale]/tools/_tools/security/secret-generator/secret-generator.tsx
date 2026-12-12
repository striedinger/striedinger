"use client";
import type * as React from "react";

import { RefreshIcon } from "@workspace/icons/refresh-icon";
import { Text } from "@workspace/ui/components/text";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { AlphabetPreset, SecretFormat } from "./secret-formats";
import type { SecretGeneratorMessageKey } from "./secret-generator-messages";

import { iosFilledButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolCopyButton } from "../../../../../../components/tools/tool-copy-button";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";
import { getNumberFormat } from "../../../../../../lib/intl-cache";
import { ownKeys } from "../../../../../../lib/values";
import { randomBytes } from "../shared/byte-encoding";
import {
  alphabetPresets,
  encodeSecret,
  getUniqueCharacters,
  randomAlphabetString,
  toEnvironmentName,
} from "./secret-formats";

interface SecretGeneratorProps {
  readonly locale: string;
  readonly messages: ToolMessages<SecretGeneratorMessageKey>;
}

interface SecretSettings {
  readonly alphabet: string;
  readonly alphabetPreset: AlphabetPreset | "custom";
  readonly byteLength: number;
  readonly count: number;
  readonly environmentName: string;
  readonly format: SecretFormat;
  readonly length: number;
  readonly asEnvironment: boolean;
}

const formatLabelKeys = {
  hex: "Hexadecimal",
  base64: "Base64",
  base64url: "Base64 URL-safe",
  base32: "Base32",
  uuid: "UUID v4",
  alphabet: "Custom alphabet",
} as const satisfies Record<SecretFormat, SecretGeneratorMessageKey>;

const presetLabelKeys = {
  alphanumeric: "Letters and digits",
  urlSafe: "URL-safe characters",
  readable: "Easy to read",
  lowercase: "Lowercase and digits",
  digits: "Digits only",
  hex: "Hexadecimal",
} as const satisfies Record<AlphabetPreset, SecretGeneratorMessageKey>;

function getEntropy(settings: SecretSettings) {
  if (settings.format === "uuid") return 122;
  if (settings.format !== "alphabet") return settings.byteLength * 8;
  const size = getUniqueCharacters(settings.alphabet).length;
  return size > 1 ? settings.length * Math.log2(size) : 0;
}

function generateSecrets(settings: SecretSettings) {
  return Array.from({ length: settings.count }, function createSecret(_, index) {
    const secret =
      settings.format === "alphabet"
        ? randomAlphabetString(settings.alphabet, settings.length)
        : encodeSecret(
            randomBytes(settings.format === "uuid" ? 16 : settings.byteLength),
            settings.format,
          );
    if (!settings.asEnvironment) return secret;
    const name = toEnvironmentName(settings.environmentName);
    return `${settings.count > 1 ? `${name}_${String(index + 1)}` : name}=${secret}`;
  }).join("\n");
}

export function SecretGenerator({ locale, messages }: SecretGeneratorProps): React.JSX.Element {
  const [settings, setSettings] = useState<SecretSettings>({
    format: "hex",
    byteLength: 32,
    alphabetPreset: "alphanumeric",
    alphabet: alphabetPresets.alphanumeric,
    length: 32,
    count: 1,
    asEnvironment: false,
    environmentName: "SECRET_KEY",
  });
  const [output, setOutput] = useState("");
  const entropy = getEntropy(settings);
  const canGenerate = entropy > 0;

  function update(change: Partial<SecretSettings>) {
    const next = { ...settings, ...change };
    setSettings(next);
    if (getEntropy(next) > 0) setOutput(generateSecrets(next));
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2 lg:items-start lg:gap-5">
      <div className="flex min-w-0 flex-col gap-6">
        <IosListSection className="px-0" header={messages.Options}>
          <ToolSelectRow
            label={messages.Format}
            value={settings.format}
            options={ownKeys(formatLabelKeys).map(function createOption(format) {
              return { value: format, label: messages[formatLabelKeys[format]] };
            })}
            onChange={function updateFormat(format) {
              update({ format });
            }}
          />
          {settings.format === "alphabet" ? (
            <>
              <ToolSelectRow
                label={messages.Characters}
                value={settings.alphabetPreset}
                options={[
                  ...ownKeys(presetLabelKeys).map(function createOption(preset) {
                    return { value: preset, label: messages[presetLabelKeys[preset]] };
                  }),
                  { value: "custom" as const, label: messages.Custom },
                ]}
                onChange={function updatePreset(alphabetPreset) {
                  update(
                    alphabetPreset === "custom"
                      ? { alphabetPreset }
                      : { alphabetPreset, alphabet: alphabetPresets[alphabetPreset] },
                  );
                }}
              />
              {settings.alphabetPreset === "custom" ? (
                <ToolTextInputRow
                  label={messages.Alphabet}
                  monospace
                  value={settings.alphabet}
                  onChange={function updateAlphabet(alphabet) {
                    update({ alphabet });
                  }}
                />
              ) : null}
              <ToolSliderRow
                label={messages.Length}
                min={8}
                max={128}
                value={settings.length}
                onChange={function updateLength(length) {
                  update({ length });
                }}
              />
            </>
          ) : null}
          {settings.format === "alphabet" || settings.format === "uuid" ? null : (
            <ToolSliderRow
              label={messages.Bytes}
              min={8}
              max={128}
              step={8}
              value={settings.byteLength}
              onChange={function updateByteLength(byteLength) {
                update({ byteLength });
              }}
            />
          )}
          <ToolSliderRow
            label={messages["How many"]}
            min={1}
            max={20}
            value={settings.count}
            onChange={function updateCount(count) {
              update({ count });
            }}
          />
          <IosSwitchRow
            label={messages["As .env lines"]}
            checked={settings.asEnvironment}
            onCheckedChange={function updateAsEnvironment(asEnvironment) {
              update({ asEnvironment });
            }}
          />
          {settings.asEnvironment ? (
            <ToolTextInputRow
              label={messages["Variable name"]}
              monospace
              value={settings.environmentName}
              onChange={function updateName(environmentName) {
                update({ environmentName });
              }}
            />
          ) : null}
        </IosListSection>
        {canGenerate ? (
          <Text className="px-5 text-ios-footnote text-ios-secondary-label">
            {formatMessage(messages["{bits} bits of randomness each"], {
              bits: getNumberFormat(locale, { maximumFractionDigits: 0 }).format(entropy),
            })}
          </Text>
        ) : (
          <Text role="alert" className="px-5 text-ios-footnote text-ios-red">
            {messages["The alphabet needs at least two different characters."]}
          </Text>
        )}
      </div>
      <div className="flex min-w-0 flex-col gap-4">
        <ToolTextPane
          heading={messages.Secrets}
          monospace
          size="md"
          value={output}
          placeholder={messages["Tap Generate to create one."]}
          action={
            <ToolCopyButton label={messages.Copy} copiedLabel={messages.Copied} value={output} />
          }
        />
        <button
          type="button"
          className={iosFilledButtonClassName}
          disabled={!canGenerate}
          onClick={function regenerate() {
            setOutput(generateSecrets(settings));
          }}
        >
          <RefreshIcon aria-hidden="true" />
          {output ? messages.Regenerate : messages.Generate}
        </button>
        <Text className="px-5 text-center text-ios-footnote text-ios-secondary-label">
          {
            messages[
              "Secrets come from your device’s secure random generator and are never sent anywhere."
            ]
          }
        </Text>
      </div>
    </div>
  );
}
