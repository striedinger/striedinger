"use client";
import type * as React from "react";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { IpCalculatorMessageKey } from "./ip-calculator-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolCopyValueRow } from "../../../../../../components/tools/tool-copy-value-row";
import { getNumberFormat } from "../../../../../../lib/intl-cache";
import { EditableValueRow } from "../web-shared/editable-value-row";
import { ipv6TypeLabelKeys } from "./ip-scope-labels";
import {
  compressIpv6,
  describeIpv6Network,
  expandIpv6,
  getEmbeddedIpv4,
  getIpv6Type,
  parseIpv6Network,
  toIpv6ReverseDns,
} from "./ipv6";

interface Ipv6PanelProps {
  readonly locale: string;
  readonly messages: ToolMessages<IpCalculatorMessageKey>;
}

export function Ipv6Panel({ locale, messages }: Ipv6PanelProps): React.JSX.Element {
  const [input, setInput] = useState("2001:db8:85a3::8a2e:370:7334/64");
  const network = parseIpv6Network(input);
  const numberFormat = getNumberFormat(locale, {});
  let rows: [string, string][] = [];
  if (network) {
    const details = describeIpv6Network(network);
    rows = [
      [messages.Compressed, compressIpv6(network.address)],
      [messages.Expanded, expandIpv6(network.address)],
      [messages["Address type"], messages[ipv6TypeLabelKeys[getIpv6Type(network.address)]]],
      [messages.Network, `${compressIpv6(details.first)}/${network.prefix}`],
      [messages["First address in prefix"], compressIpv6(details.first)],
      [messages["Last address in prefix"], compressIpv6(details.last)],
      [
        messages["Addresses in prefix"],
        `${numberFormat.format(details.count)} (2^${128 - network.prefix})`,
      ],
      [messages["Embedded IPv4"], getEmbeddedIpv4(network.address) ?? ""],
      [messages["Reverse DNS name"], toIpv6ReverseDns(network.address)],
      [messages["As an integer"], network.address.toString()],
    ];
  }

  return (
    <>
      <IosListSection
        className="px-0"
        footer={
          network ? undefined : (
            <span role="alert" className="text-ios-red">
              {messages["Enter an IPv6 address, optionally with a prefix such as /64."]}
            </span>
          )
        }
      >
        <EditableValueRow
          label={messages["IPv6 address and prefix"]}
          value={input}
          invalid={!network}
          placeholder="2001:db8::1/64"
          copyLabel={messages.Copy}
          copiedLabel={messages.Copied}
          onChange={setInput}
        />
      </IosListSection>
      {network ? (
        <IosListSection className="px-0" label={messages.IPv6}>
          {rows
            .filter(function hasValue([, value]: readonly [string, string]) {
              return value !== "";
            })
            .map(function renderRow([label, value]: readonly [string, string]) {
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
