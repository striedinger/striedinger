"use client";
import type * as React from "react";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { IpCalculatorMessageKey } from "./ip-calculator-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolCopyButton } from "../../../../../../components/tools/tool-copy-button";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";
import { EditableValueRow } from "../web-shared/editable-value-row";
import { formatIpv4Network, ipv4RangeToCidrs, parseIpv4 } from "./ipv4";

interface RangePanelProps {
  readonly messages: ToolMessages<IpCalculatorMessageKey>;
}

export function RangePanel({ messages }: RangePanelProps): React.JSX.Element {
  const [start, setStart] = useState("192.168.0.1");
  const [end, setEnd] = useState("192.168.0.100");
  const startAddress = parseIpv4(start);
  const endAddress = parseIpv4(end);
  const isValid =
    startAddress !== undefined && endAddress !== undefined && startAddress <= endAddress;
  const blocks = isValid ? ipv4RangeToCidrs(startAddress, endAddress) : [];
  const output = blocks
    .map(function mapFormatIpv4Network(entryValue) {
      return formatIpv4Network(entryValue);
    })
    .join("\n");

  return (
    <>
      <IosListSection
        className="px-0"
        footer={
          isValid ? undefined : (
            <span role="alert" className="text-ios-red">
              {messages["Enter two IPv4 addresses with the first not after the last."]}
            </span>
          )
        }
      >
        <EditableValueRow
          label={messages["First address"]}
          value={start}
          invalid={startAddress === undefined}
          copyLabel={messages.Copy}
          copiedLabel={messages.Copied}
          onChange={setStart}
        />
        <EditableValueRow
          label={messages["Last address"]}
          value={end}
          invalid={endAddress === undefined}
          copyLabel={messages.Copy}
          copiedLabel={messages.Copied}
          onChange={setEnd}
        />
      </IosListSection>
      {isValid ? (
        <ToolTextPane
          heading={messages["CIDR blocks"]}
          value={output}
          monospace
          size="sm"
          action={
            <ToolCopyButton label={messages.Copy} copiedLabel={messages.Copied} value={output} />
          }
          footer={formatMessage(messages["{count} CIDR blocks cover this range."], {
            count: blocks.length,
          })}
        />
      ) : null}
    </>
  );
}
