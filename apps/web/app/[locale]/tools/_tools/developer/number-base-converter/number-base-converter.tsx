"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { NumberBaseConverterMessageKey } from "./number-base-converter-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { isOneOf } from "../../../../../../lib/values";
import { EditableValueRow } from "../web-shared/editable-value-row";
import {
  formatInBase,
  fromText,
  groupDigits,
  parseInBase,
  toAsciiText,
  toTwosComplement,
  twosComplementWidths,
  type TwosComplementWidth,
} from "./base-convert";

interface NumberBaseConverterProps {
  readonly messages: ToolMessages<NumberBaseConverterMessageKey>;
}

type FieldId = "binary" | "octal" | "decimal" | "hex" | "custom" | "text";

const fixedFields = [
  { id: "binary", base: 2, labelKey: "Binary", groupSize: 4 },
  { id: "octal", base: 8, labelKey: "Octal", groupSize: 3 },
  { id: "decimal", base: 10, labelKey: "Decimal", groupSize: 3 },
  { id: "hex", base: 16, labelKey: "Hexadecimal", groupSize: 2 },
] as const satisfies readonly {
  readonly base: number;
  readonly groupSize: number;
  readonly id: FieldId;
  readonly labelKey: NumberBaseConverterMessageKey;
}[];

export function NumberBaseConverter({ messages }: NumberBaseConverterProps): React.JSX.Element {
  const [source, setSource] = useState<{ readonly field: FieldId; readonly text: string }>({
    field: "decimal",
    text: "255",
  });
  const [customBase, setCustomBase] = useState(36);
  const [isGrouped, setIsGrouped] = useState(false);
  const [isUppercase, setIsUppercase] = useState(true);
  const [bitWidth, setBitWidth] = useState<TwosComplementWidth>(8);

  function getBase(field: FieldId) {
    if (field === "custom") return customBase;
    if (field === "text") return 0;
    return (
      fixedFields.find(function matchesField(fixedField) {
        return fixedField.id === field;
      })?.base ?? 10
    );
  }

  const sourceBase = getBase(source.field);
  const value =
    source.field === "text"
      ? fromText(source.text)
      : source.text.trim()
        ? parseInBase(source.text, sourceBase)
        : undefined;
  const isInvalid = source.field !== "text" && source.text.trim() !== "" && value === undefined;

  function display(field: FieldId, base: number, groupSize: number) {
    if (field === source.field) return source.text;
    if (value === undefined) return "";
    if (field === "text") return toAsciiText(value);
    const text = formatInBase(value, base, isUppercase);
    return isGrouped ? groupDigits(text, groupSize) : text;
  }

  const twosComplement = value === undefined ? undefined : toTwosComplement(value, bitWidth);
  const bitLength =
    value === undefined ? 0 : (value < BigInt(0) ? -value : value).toString(2).length;

  return (
    <>
      <IosListSection
        className="px-0"
        footer={
          isInvalid ? (
            <span className="text-ios-red" role="alert">
              {formatMessage(messages["Not a valid number in base {base}."], { base: sourceBase })}
            </span>
          ) : (
            messages[
              "Type a number in any field; the others update as you type. Numbers of any size are supported."
            ]
          )
        }
      >
        {fixedFields.map(function renderField(field) {
          return (
            <EditableValueRow
              key={field.id}
              label={messages[field.labelKey]}
              value={display(field.id, field.base, field.groupSize)}
              invalid={isInvalid && source.field === field.id}
              copyLabel={messages.Copy}
              copiedLabel={messages.Copied}
              onChange={function updateField(text) {
                setSource({ field: field.id, text });
              }}
            />
          );
        })}
        <EditableValueRow
          label={formatMessage(messages["Base {base}"], { base: customBase })}
          value={display("custom", customBase, 4)}
          invalid={isInvalid && source.field === "custom"}
          copyLabel={messages.Copy}
          copiedLabel={messages.Copied}
          onChange={function updateCustom(text) {
            setSource({ field: "custom", text });
          }}
        />
        <EditableValueRow
          label={messages["Text as bytes"]}
          value={display("text", 0, 0)}
          copyLabel={messages.Copy}
          copiedLabel={messages.Copied}
          onChange={function updateText(text) {
            setSource({ field: "text", text });
          }}
        />
      </IosListSection>
      <IosListSection className="px-0" header={messages.Options}>
        <ToolSliderRow
          label={messages["Custom base"]}
          min={2}
          max={36}
          value={customBase}
          onChange={function changeBase(nextBase) {
            if (source.field === "custom" && value !== undefined) {
              setSource({ field: "custom", text: formatInBase(value, nextBase, isUppercase) });
            }
            setCustomBase(nextBase);
          }}
        />
        <IosSwitchRow
          label={messages["Group digits"]}
          checked={isGrouped}
          onCheckedChange={setIsGrouped}
        />
        <IosSwitchRow
          label={messages["Uppercase letters"]}
          checked={isUppercase}
          onCheckedChange={setIsUppercase}
        />
      </IosListSection>
      <IosListSection className="px-0" header={messages["Two's complement"]}>
        <ToolSelectRow
          label={messages["Bit width"]}
          value={String(bitWidth)}
          options={twosComplementWidths.map(function createOption(width) {
            return {
              value: String(width),
              label: formatMessage(messages["{bits} bits"], { bits: width }),
            };
          })}
          onChange={function selectWidth(nextWidth) {
            const selected = Number(nextWidth);
            if (isOneOf(twosComplementWidths, selected)) setBitWidth(selected);
          }}
        />
        {twosComplement ? (
          <>
            <IosValueRow
              label={messages.Binary}
              value={groupDigits(twosComplement.binary, 4)}
              monospaceValue
            />
            <IosValueRow label={messages.Hexadecimal} value={twosComplement.hex} monospaceValue />
            <IosValueRow
              label={messages.Signed}
              value={twosComplement.signed.toString()}
              monospaceValue
            />
            <IosValueRow
              label={messages.Unsigned}
              value={twosComplement.unsigned.toString()}
              monospaceValue
            />
          </>
        ) : value === undefined ? null : (
          <li className="px-4 py-3">
            <Text className="text-ios-subheadline text-ios-orange">
              {formatMessage(messages["Does not fit in {bits} bits."], { bits: bitWidth })}
            </Text>
          </li>
        )}
        {value === undefined ? null : (
          <IosValueRow label={messages["Bit length"]} value={String(bitLength)} />
        )}
      </IosListSection>
      <Text className="px-5 text-ios-footnote text-ios-secondary-label">
        {messages["Everything runs on this device. Nothing is uploaded."]}
      </Text>
    </>
  );
}
