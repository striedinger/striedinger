"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { IpCalculatorMessageKey } from "./ip-calculator-messages";

import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { ConvertPanel } from "./convert-panel";
import { Ipv6Panel } from "./ipv6-panel";
import { RangePanel } from "./range-panel";
import { SplitPanel } from "./split-panel";
import { SubnetPanel } from "./subnet-panel";

interface IpCalculatorProps {
  readonly locale: string;
  readonly messages: ToolMessages<IpCalculatorMessageKey>;
}

type IpMode = "subnet" | "split" | "range" | "ipv6" | "convert";

export function IpCalculator({ locale, messages }: IpCalculatorProps): React.JSX.Element {
  const [mode, setMode] = useState<IpMode>("subnet");

  return (
    <>
      <IosSegmentedControl
        label={messages.Mode}
        value={mode}
        options={[
          { value: "subnet", label: messages.Subnet },
          { value: "split", label: messages.Split },
          { value: "range", label: messages.Range },
          { value: "ipv6", label: messages.IPv6 },
          { value: "convert", label: messages.Convert },
        ]}
        onChange={setMode}
      />
      {mode === "subnet" ? <SubnetPanel locale={locale} messages={messages} /> : null}
      {mode === "split" ? <SplitPanel locale={locale} messages={messages} /> : null}
      {mode === "range" ? <RangePanel messages={messages} /> : null}
      {mode === "ipv6" ? <Ipv6Panel locale={locale} messages={messages} /> : null}
      {mode === "convert" ? <ConvertPanel messages={messages} /> : null}
      <Text className="px-5 text-ios-footnote text-ios-secondary-label">
        {messages["Everything runs on this device. Nothing is uploaded."]}
      </Text>
    </>
  );
}
