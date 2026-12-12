"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { Base64MessageKey } from "./base64-messages";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolCopyButton } from "../../../../../../components/tools/tool-copy-button";
import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";
import { useDebouncedValue } from "../../../../../../lib/tools/use-debounced-value";
import { decodeBase64, encodeBase64, parseDataUrl, wrapLines } from "./base64-codec";
import { describeBase64Error } from "./describe-base64-error";

interface Base64TextPanelProps {
  readonly messages: ToolMessages<Base64MessageKey>;
}

const textEncoder = new TextEncoder();
const strictDecoder = new TextDecoder("utf-8", { fatal: true });

export function Base64TextPanel({ messages }: Base64TextPanelProps): React.JSX.Element {
  const [input, setInput] = useState("");
  const [isEncoding, setIsEncoding] = useState(true);
  const [urlSafe, setUrlSafe] = useState(false);
  const [padding, setPadding] = useState(true);
  const [wrap, setWrap] = useState(false);
  const debouncedInput = useDebouncedValue(input, 120);
  const { output, error } = convert();

  function convert(): { readonly output: string; readonly error: string | null } {
    if (isEncoding) {
      const encoded = encodeBase64(textEncoder.encode(debouncedInput), { padding, urlSafe });
      return { output: wrap ? wrapLines(encoded, 76) : encoded, error: null };
    }
    const decoded = decodeBase64(parseDataUrl(debouncedInput)?.base64 ?? debouncedInput);
    if (!decoded.ok) return { output: "", error: describeBase64Error(decoded, messages) };
    try {
      return { output: strictDecoder.decode(decoded.bytes), error: null };
    } catch {
      return {
        output: "",
        error: messages["These bytes are not UTF-8 text. Use Base64 to file to save them."],
      };
    }
  }

  return (
    <>
      <IosSegmentedControl
        label={messages.Direction}
        value={isEncoding ? "encode" : "decode"}
        options={[
          { value: "encode", label: messages.Encode },
          { value: "decode", label: messages.Decode },
        ]}
        onChange={function selectDirection(direction) {
          setIsEncoding(direction === "encode");
        }}
      />
      {isEncoding ? (
        <IosListSection className="px-0" header={messages.Options}>
          <IosSwitchRow
            label={messages["URL-safe (Base64url)"]}
            checked={urlSafe}
            onCheckedChange={setUrlSafe}
          />
          <IosSwitchRow label={messages.Padding} checked={padding} onCheckedChange={setPadding} />
          <IosSwitchRow
            label={messages["Wrap lines at 76 characters (MIME)"]}
            checked={wrap}
            onCheckedChange={setWrap}
          />
        </IosListSection>
      ) : null}
      <ToolTextPane
        heading={messages.Input}
        value={input}
        monospace={!isEncoding}
        placeholder={
          isEncoding
            ? messages["Type or paste text to encode"]
            : messages["Paste Base64 or a data URL"]
        }
        action={
          <button
            type="button"
            className={iosChipButtonClassName}
            disabled={!output}
            onClick={function swapDirection() {
              setInput(output);
              setIsEncoding(!isEncoding);
            }}
          >
            {messages.Swap}
          </button>
        }
        onChange={setInput}
      />
      <ToolTextPane
        heading={messages.Output}
        value={output}
        monospace={isEncoding}
        invalid={error !== null}
        action={
          <ToolCopyButton label={messages.Copy} copiedLabel={messages.Copied} value={output} />
        }
        footer={
          <>
            {error === null ? null : (
              <Text role="alert" className="text-ios-footnote text-ios-red">
                {error}
              </Text>
            )}
            <Text className="text-ios-footnote text-ios-secondary-label">
              {messages["Everything runs on this device. Nothing is uploaded."]}
            </Text>
          </>
        }
      />
    </>
  );
}
