"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { UrlToolkitMessageKey } from "./url-toolkit-messages";

import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { GithubPanel } from "./github-panel";
import { QueryBuilderPanel } from "./query-builder-panel";
import { UrlCleanPanel } from "./url-clean-panel";
import { UrlParsePanel } from "./url-parse-panel";
import { UtmBuilderPanel } from "./utm-builder-panel";

interface UrlToolkitProps {
  readonly messages: ToolMessages<UrlToolkitMessageKey>;
}

type UrlMode = "parse" | "build" | "utm" | "clean" | "github";

export function UrlToolkit({ messages }: UrlToolkitProps): React.JSX.Element {
  const [mode, setMode] = useState<UrlMode>("parse");

  return (
    <>
      <IosSegmentedControl
        label={messages.Mode}
        value={mode}
        options={[
          { value: "parse", label: messages.Parse },
          { value: "build", label: messages.Build },
          { value: "utm", label: messages.UTM },
          { value: "clean", label: messages.Clean },
          { value: "github", label: messages.GitHub },
        ]}
        onChange={setMode}
      />
      {mode === "parse" ? <UrlParsePanel messages={messages} /> : null}
      {mode === "build" ? <QueryBuilderPanel messages={messages} /> : null}
      {mode === "utm" ? <UtmBuilderPanel messages={messages} /> : null}
      {mode === "clean" ? <UrlCleanPanel messages={messages} /> : null}
      {mode === "github" ? <GithubPanel messages={messages} /> : null}
      <Text className="px-5 text-ios-footnote text-ios-secondary-label">
        {messages["Everything runs on this device. Nothing is uploaded."]}
      </Text>
    </>
  );
}
