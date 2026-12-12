"use client";
import type * as React from "react";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { IpCalculatorMessageKey } from "./ip-calculator-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolCopyValueRow } from "../../../../../../components/tools/tool-copy-value-row";
import { EditableValueRow } from "../web-shared/editable-value-row";
import { getIpv4Formats } from "./ipv4";
import { parseIpv4OrMapped } from "./ipv6";

interface ConvertPanelProps {
  readonly messages: ToolMessages<IpCalculatorMessageKey>;
}

export function ConvertPanel({ messages }: ConvertPanelProps): React.JSX.Element {
  const [input, setInput] = useState("192.168.1.1");
  const address = parseIpv4OrMapped(input);
  const formats = address === undefined ? undefined : getIpv4Formats(address);
  const rows: [string, string][] = formats
    ? [
        [messages["Dotted decimal"], formats.dotted],
        [messages.Integer, formats.integer],
        [messages.Hexadecimal, formats.hex],
        [messages["Dotted hexadecimal"], formats.dottedHex],
        [messages.Binary, formats.binary],
        [messages.Octal, formats.octal],
        [messages["Dotted octal"], formats.dottedOctal],
        [messages["IPv4-mapped IPv6"], formats.mappedIpv6],
        [messages["IPv4-mapped IPv6 (hex)"], formats.mappedIpv6Hex],
        [messages["Reverse DNS name"], formats.reverseDns],
      ]
    : [];

  return (
    <>
      <IosListSection
        className="px-0"
        footer={
          formats ? undefined : (
            <span role="alert" className="text-ios-red">
              {
                messages[
                  "Enter an IPv4 address as dotted decimal, an integer, hexadecimal, binary, octal, or IPv4-mapped IPv6."
                ]
              }
            </span>
          )
        }
      >
        <EditableValueRow
          label={messages["IPv4 address in any format"]}
          value={input}
          invalid={!formats}
          copyLabel={messages.Copy}
          copiedLabel={messages.Copied}
          onChange={setInput}
        />
      </IosListSection>
      {formats ? (
        <IosListSection className="px-0" label={messages.Convert}>
          {rows.map(function renderRow([label, value]: readonly [string, string]) {
            return (
              <ToolCopyValueRow
                key={label}
                label={label}
                value={value}
                monospace
                copyLabel={messages.Copy}
                copiedLabel={messages.Copied}
              />
            );
          })}
        </IosListSection>
      ) : null}
    </>
  );
}
