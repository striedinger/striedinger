"use client";
import type * as React from "react";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { IpCalculatorMessageKey } from "./ip-calculator-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolCopyValueRow } from "../../../../../../components/tools/tool-copy-value-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { getNumberFormat } from "../../../../../../lib/intl-cache";
import { EditableValueRow } from "../web-shared/editable-value-row";
import { ipv4ScopeLabelKeys } from "./ip-scope-labels";
import {
  describeIpv4Network,
  formatIpv4,
  getIpv4Class,
  getIpv4Scope,
  parseIpv4Network,
  toDottedBinary,
} from "./ipv4";

interface SubnetPanelProps {
  readonly locale: string;
  readonly messages: ToolMessages<IpCalculatorMessageKey>;
}

function formatPrefix(prefix: number) {
  return `/${prefix}`;
}

export function SubnetPanel({ locale, messages }: SubnetPanelProps): React.JSX.Element {
  const [input, setInput] = useState("192.168.1.10/24");
  const network = parseIpv4Network(input);
  const details = network ? describeIpv4Network(network) : undefined;
  const numberFormat = getNumberFormat(locale, {});

  const rows: [string, string][] = details
    ? [
        [messages.Network, `${formatIpv4(details.network)}/${details.prefix}`],
        [messages.Netmask, formatIpv4(details.mask)],
        [messages["Wildcard mask"], formatIpv4(details.wildcard)],
        [messages.Broadcast, details.prefix < 31 ? formatIpv4(details.broadcast) : ""],
        [messages["First usable host"], formatIpv4(details.firstHost)],
        [messages["Last usable host"], formatIpv4(details.lastHost)],
        [messages["Usable hosts"], numberFormat.format(details.hostCount)],
        [messages["Total addresses"], numberFormat.format(details.totalAddresses)],
        [messages["Netmask in binary"], toDottedBinary(details.mask)],
        [messages["Address in binary"], toDottedBinary(details.address)],
        [messages.Class, getIpv4Class(details.address)],
        [messages["Address type"], messages[ipv4ScopeLabelKeys[getIpv4Scope(details.address)]]],
      ]
    : [];

  return (
    <>
      <IosListSection
        className="px-0"
        footer={
          details ? undefined : (
            <span role="alert" className="text-ios-red">
              {messages["Enter an IPv4 address with a prefix or netmask, such as 192.168.1.10/24."]}
            </span>
          )
        }
      >
        <EditableValueRow
          label={messages["Address and prefix"]}
          value={input}
          invalid={!details}
          placeholder="192.168.1.10/24"
          copyLabel={messages.Copy}
          copiedLabel={messages.Copied}
          onChange={setInput}
        />
        <ToolSliderRow
          label={messages["Prefix length"]}
          min={0}
          max={32}
          value={network?.prefix ?? 24}
          formatValue={formatPrefix}
          onChange={function changePrefix(prefix) {
            setInput(`${formatIpv4(network?.address ?? 0)}/${prefix}`);
          }}
        />
      </IosListSection>
      {details ? (
        <IosListSection className="px-0" label={messages.Network}>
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
