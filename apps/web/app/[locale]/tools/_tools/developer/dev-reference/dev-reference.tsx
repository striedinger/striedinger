"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { DevReferenceMessageKey } from "./dev-reference-messages";

import { IosSearchField } from "../../../../../../components/ios/ios-search-field";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { AsciiSection } from "./ascii-section";
import { GitSection } from "./git-section";
import { HeaderSection } from "./header-section";
import { MimeTypeSection } from "./mime-type-section";
import { StatusCodeSection } from "./status-code-section";

interface DevReferenceProps {
  readonly messages: ToolMessages<DevReferenceMessageKey>;
}

type ReferenceSection = "status" | "headers" | "mime" | "ascii" | "git";

const maximumQueryLength = 100;

export function DevReference({ messages }: DevReferenceProps): React.JSX.Element {
  const [section, setSection] = useState<ReferenceSection>("status");
  const [query, setQuery] = useState("");
  const sectionProps = { messages, query };

  return (
    <>
      <IosSegmentedControl
        label={messages.Section}
        value={section}
        options={[
          { value: "status", label: messages["Status codes"] },
          { value: "headers", label: messages.Headers },
          { value: "mime", label: messages["MIME types"] },
          { value: "ascii", label: messages.ASCII },
          { value: "git", label: messages.Git },
        ]}
        onChange={setSection}
      />
      <IosSearchField
        aria-label={messages.Search}
        placeholder={messages.Search}
        cancelLabel={messages.Cancel}
        clearLabel={messages["Clear text"]}
        maxLength={maximumQueryLength}
        value={query}
        onValueChange={setQuery}
        onCancel={function clearQuery() {
          setQuery("");
        }}
      />
      <div className="peer/results flex flex-col gap-6">
        {section === "status" ? <StatusCodeSection {...sectionProps} /> : null}
        {section === "headers" ? <HeaderSection {...sectionProps} /> : null}
        {section === "mime" ? <MimeTypeSection {...sectionProps} /> : null}
        {section === "ascii" ? <AsciiSection {...sectionProps} /> : null}
        {section === "git" ? <GitSection {...sectionProps} /> : null}
      </div>
      <Text
        aria-live="polite"
        aria-atomic="true"
        className="hidden px-5 text-center text-ios-subheadline text-ios-secondary-label peer-empty/results:block"
      >
        {formatMessage(messages["No results for “{query}”."], { query: query.trim() })}
      </Text>
    </>
  );
}
