"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { CodecResult } from "./codec-result";
import type { TextEncoderMessageKey } from "./text-encoder-messages";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { ToolCopyButton } from "../../../../../../components/tools/tool-copy-button";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";
import { useDebouncedValue } from "../../../../../../lib/tools/use-debounced-value";
import { MorsePlayer } from "./morse-player";
import { TextCodecOptionRows } from "./text-codec-option-rows";
import {
  defaultTextCodecOptions,
  runTextCodec,
  textSchemes,
  type CodecDirection,
  type TextScheme,
} from "./text-schemes";

interface TextEncoderToolProps {
  readonly messages: ToolMessages<TextEncoderMessageKey>;
}

const schemeLabels: Readonly<Record<TextScheme, TextEncoderMessageKey | null>> = {
  url: "URL encoding",
  html: "HTML entities",
  hex: "Hexadecimal",
  binary: "Binary",
  decimal: "Decimal bytes",
  octal: "Octal bytes",
  unicode: "Unicode escapes",
  "code-points": "Code points",
  base32: null,
  rot13: null,
  rot47: null,
  morse: "Morse code",
  "quoted-printable": "Quoted-printable",
};

const invariantSchemeLabels: Readonly<Partial<Record<TextScheme, string>>> = {
  base32: "Base32",
  rot13: "ROT13",
  rot47: "ROT47",
};

const errorMessages = {
  "invalid-percent": "The text has a malformed percent escape.",
  "invalid-utf8": "The decoded bytes are not valid UTF-8 text.",
  "invalid-hex": "Hex digits must come in pairs of 0–9 and A–F. Check “{detail}”.",
  "invalid-binary": "Binary bytes must be groups of eight 0s and 1s. Check “{detail}”.",
  "invalid-decimal": "Decimal bytes must be numbers from 0 to 255. Check “{detail}”.",
  "invalid-octal": "Octal bytes must be numbers from 0 to 377. Check “{detail}”.",
  "invalid-escape": "This escape sequence is not valid: {detail}",
  "invalid-code-point": "Code points must be hex values from U+0000 to U+10FFFF. Check “{detail}”.",
  "invalid-base32": "“{detail}” is not in the Base32 alphabet.",
  "unknown-morse": "These sequences are not international Morse code: {detail}",
  "unsupported-morse": "These characters have no Morse code: {detail}",
  "invalid-quoted-printable": "This = escape is not valid quoted-printable: {detail}",
} as const satisfies Record<string, TextEncoderMessageKey>;

const maximumInputLength = 1_000_000;

function isSymmetric(scheme: TextScheme) {
  return scheme === "rot13" || scheme === "rot47";
}

export function TextEncoderTool({ messages }: TextEncoderToolProps): React.JSX.Element {
  const [input, setInput] = useState("");
  const [scheme, setScheme] = useState<TextScheme>("url");
  const [direction, setDirection] = useState<CodecDirection>("encode");
  const [options, setOptions] = useState(defaultTextCodecOptions);
  const debouncedInput = useDebouncedValue(input, 120);
  const result: CodecResult = runTextCodec(debouncedInput, scheme, direction, options);
  const output = result.ok ? result.value : "";

  function labelScheme(value: TextScheme) {
    const key = schemeLabels[value];
    return key === null ? (invariantSchemeLabels[value] ?? value) : messages[key];
  }

  function swap() {
    setInput(output);
    if (!isSymmetric(scheme)) setDirection(direction === "encode" ? "decode" : "encode");
  }

  return (
    <>
      <IosListSection className="px-0">
        <ToolSelectRow
          label={messages.Scheme}
          value={scheme}
          options={textSchemes.map(function createOption(value) {
            return { value, label: labelScheme(value) };
          })}
          onChange={setScheme}
        />
        <TextCodecOptionRows
          scheme={scheme}
          direction={direction}
          options={options}
          messages={messages}
          onChange={setOptions}
        />
      </IosListSection>
      {isSymmetric(scheme) ? (
        <Text className="-mt-4 px-5 text-ios-footnote text-ios-secondary-label">
          {
            messages[
              "ROT13 and ROT47 are their own inverse: applying them again restores the text."
            ]
          }
        </Text>
      ) : (
        <IosSegmentedControl
          label={messages.Direction}
          value={direction}
          options={[
            { value: "encode", label: messages.Encode },
            { value: "decode", label: messages.Decode },
          ]}
          onChange={setDirection}
        />
      )}
      <ToolTextPane
        heading={messages.Input}
        value={input}
        monospace={direction === "decode"}
        maxLength={maximumInputLength}
        placeholder={
          direction === "encode"
            ? messages["Type or paste text to encode"]
            : messages["Paste text to decode"]
        }
        action={
          <button
            type="button"
            className={iosChipButtonClassName}
            disabled={!output}
            onClick={swap}
          >
            {messages.Swap}
          </button>
        }
        onChange={setInput}
      />
      <ToolTextPane
        heading={messages.Output}
        value={output}
        monospace={direction === "encode"}
        invalid={!result.ok}
        action={
          <ToolCopyButton label={messages.Copy} copiedLabel={messages.Copied} value={output} />
        }
        footer={
          <>
            {result.ok ? null : (
              <Text role="alert" className="text-ios-footnote wrap-anywhere text-ios-red">
                {formatMessage(messages[errorMessages[result.error]], {
                  detail: result.detail ?? "",
                })}
              </Text>
            )}
            <Text className="text-ios-footnote text-ios-secondary-label">
              {messages["Everything runs on this device. Nothing is uploaded."]}
            </Text>
          </>
        }
      />
      {scheme === "morse" ? (
        <MorsePlayer morse={direction === "encode" ? output : debouncedInput} messages={messages} />
      ) : null}
    </>
  );
}
