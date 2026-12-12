"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { IpCalculatorMessageKey } from "./ip-calculator-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolCopyButton } from "../../../../../../components/tools/tool-copy-button";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { getNumberFormat } from "../../../../../../lib/intl-cache";
import { EditableValueRow } from "../web-shared/editable-value-row";
import {
  describeIpv4Network,
  formatIpv4,
  formatIpv4Network,
  maximumListedSubnets,
  parseIpv4Network,
  prefixForHostCount,
  prefixForSubnetCount,
  splitIpv4Network,
} from "./ipv4";

interface SplitPanelProps {
  readonly locale: string;
  readonly messages: ToolMessages<IpCalculatorMessageKey>;
}

type SplitMode = "count" | "prefix" | "hosts";

export function SplitPanel({ locale, messages }: SplitPanelProps): React.JSX.Element {
  const [input, setInput] = useState("10.0.0.0/24");
  const [splitMode, setSplitMode] = useState<SplitMode>("count");
  const [amount, setAmount] = useState(4);
  const network = parseIpv4Network(input);
  const numberFormat = getNumberFormat(locale, {});
  const safeAmount = Number.isFinite(amount) ? Math.max(1, Math.floor(amount)) : 1;
  const newPrefix = network
    ? splitMode === "count"
      ? prefixForSubnetCount(network.prefix, safeAmount)
      : splitMode === "prefix"
        ? safeAmount
        : prefixForHostCount(safeAmount)
    : undefined;
  const split =
    network && newPrefix !== undefined ? splitIpv4Network(network, newPrefix) : undefined;
  const listedText = split ? split.subnets.map(formatIpv4Network).join("\n") : "";

  return (
    <>
      <IosListSection
        className="px-0"
        footer={
          network ? (
            split ? undefined : (
              <span role="alert" className="text-ios-red">
                {messages["The new prefix must be between the network's prefix and /32."]}
              </span>
            )
          ) : (
            <span role="alert" className="text-ios-red">
              {messages["Enter an IPv4 address with a prefix or netmask, such as 192.168.1.10/24."]}
            </span>
          )
        }
      >
        <EditableValueRow
          label={messages["Network to split"]}
          value={input}
          invalid={!network}
          placeholder="10.0.0.0/24"
          copyLabel={messages.Copy}
          copiedLabel={messages.Copied}
          onChange={setInput}
        />
        <ToolSelectRow
          label={messages["Split by"]}
          value={splitMode}
          options={[
            { value: "count", label: messages["Number of subnets"] },
            { value: "prefix", label: messages["Prefix length"] },
            { value: "hosts", label: messages["Hosts per subnet"] },
          ]}
          onChange={setSplitMode}
        />
        <ToolNumberRow
          label={splitMode === "prefix" ? messages["Prefix length"] : messages.Count}
          min={1}
          {...(splitMode === "prefix" ? { max: 32 } : {})}
          step={1}
          value={amount}
          onChange={setAmount}
        />
      </IosListSection>
      {split ? (
        <section className="flex flex-col" aria-live="polite">
          <div className="flex min-h-9 items-end justify-between gap-3 px-5 pb-1.5">
            <Text as="h2" className="text-ios-subheadline font-semibold text-ios-secondary-label">
              {formatMessage(messages["{count} subnets of /{prefix}"], {
                count: numberFormat.format(split.total),
                prefix: newPrefix ?? 0,
              })}
            </Text>
            <ToolCopyButton
              label={messages.Copy}
              copiedLabel={messages.Copied}
              value={listedText}
            />
          </div>
          <ol className="m-0 list-none overflow-hidden rounded-ios-xl bg-ios-grouped-cell p-0">
            {split.subnets.map(function renderSubnet(subnet) {
              const details = describeIpv4Network(subnet);
              return (
                <li
                  key={subnet.address}
                  className="relative flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 px-4 py-2.5 not-last:after:absolute not-last:after:right-0 not-last:after:bottom-0 not-last:after:left-4 not-last:after:h-px not-last:after:scale-y-50 not-last:after:bg-ios-separator"
                >
                  <Text as="span" family="mono" className="text-ios-subheadline text-ios-label">
                    {formatIpv4Network(subnet)}
                  </Text>
                  <Text
                    as="span"
                    family="mono"
                    className="text-ios-footnote text-ios-secondary-label"
                  >
                    {`${formatIpv4(details.firstHost)} – ${formatIpv4(details.lastHost)} · ${numberFormat.format(details.hostCount)}`}
                  </Text>
                </li>
              );
            })}
          </ol>
          {split.total > maximumListedSubnets ? (
            <Text className="px-5 pt-2 text-ios-footnote text-ios-secondary-label">
              {formatMessage(messages["Showing the first {count}."], {
                count: numberFormat.format(maximumListedSubnets),
              })}
            </Text>
          ) : null}
        </section>
      ) : null}
    </>
  );
}
