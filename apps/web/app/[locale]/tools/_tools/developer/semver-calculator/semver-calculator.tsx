"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { useEffect, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { SemverCalculatorMessageKey } from "./semver-calculator-messages";
import type { SemverTools } from "./semver-labels";
import type * as SemverToolsModule from "./semver-tools";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";
import { ToolCopyValueRow } from "../../../../../../components/tools/tool-copy-value-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { consumeResult } from "../../../../../../lib/consume-result";
import { EditableValueRow } from "../web-shared/editable-value-row";
import { CompareSection } from "./compare-section";
import { RangeSection } from "./range-section";
import { bumpLabelKeys } from "./semver-labels";
import { SortSection } from "./sort-section";

interface SemverCalculatorProps {
  readonly locale: string;
  readonly messages: ToolMessages<SemverCalculatorMessageKey>;
}

export function SemverCalculator({ locale, messages }: SemverCalculatorProps): React.JSX.Element {
  const [tools, setTools] = useState<SemverTools | undefined>();
  const [version, setVersion] = useState("1.4.2-beta.3+build.45");
  const [identifier, setIdentifier] = useState("beta");
  const [isLoose, setIsLoose] = useState(false);
  const [includePrerelease, setIncludePrerelease] = useState(false);

  useEffect(function loadSemverTools() {
    let isCurrent = true;
    void consumeResult(import("./semver-tools"), function storeTools<
      ModuleType extends typeof SemverToolsModule,
    >(module: Readonly<ModuleType>) {
      if (isCurrent) setTools(module);
    });
    return function ignoreLateLoad() {
      isCurrent = false;
    };
  }, []);

  const parsed = tools?.describeVersion(version, isLoose);
  const isInvalid = tools !== undefined && version.trim() !== "" && parsed === undefined;
  const bumps = tools && parsed ? tools.getBumps(version, identifier, isLoose) : [];

  return (
    <>
      <IosListSection
        className="px-0"
        header={messages.Version}
        footer={
          isInvalid ? (
            <span role="alert" className="text-ios-red">
              {messages["Not a valid semantic version."]}
            </span>
          ) : undefined
        }
      >
        <EditableValueRow
          label={messages.Version}
          value={version}
          invalid={isInvalid}
          copyLabel={messages.Copy}
          copiedLabel={messages.Copied}
          onChange={setVersion}
        />
        {parsed ? (
          <>
            <IosValueRow
              label={messages.Valid}
              value={parsed.version}
              status="positive"
              monospaceValue
            />
            <IosValueRow label={messages.Major} value={String(parsed.major)} />
            <IosValueRow label={messages.Minor} value={String(parsed.minor)} />
            <IosValueRow label={messages.Patch} value={String(parsed.patch)} />
            <IosValueRow
              label={messages.Prerelease}
              value={parsed.prerelease || "—"}
              monospaceValue
            />
            <IosValueRow
              label={messages["Build metadata"]}
              value={parsed.build || "—"}
              monospaceValue
            />
          </>
        ) : null}
      </IosListSection>
      {bumps.length > 0 ? (
        <IosListSection className="px-0" header={messages["Next versions"]}>
          <ToolTextInputRow
            label={messages["Prerelease identifier"]}
            value={identifier}
            placeholder="beta"
            monospace
            onChange={setIdentifier}
          />
          {bumps.map(function renderBump([type, nextVersion]) {
            return (
              <ToolCopyValueRow
                key={type}
                label={messages[bumpLabelKeys[type]]}
                value={nextVersion}
                monospace
                copyLabel={messages.Copy}
                copiedLabel={messages.Copied}
              />
            );
          })}
        </IosListSection>
      ) : null}
      <IosListSection className="px-0" header={messages.Options}>
        <IosSwitchRow
          label={messages["Loose parsing"]}
          checked={isLoose}
          onCheckedChange={setIsLoose}
        />
        <IosSwitchRow
          label={messages["Include prereleases in ranges"]}
          checked={includePrerelease}
          onCheckedChange={setIncludePrerelease}
        />
      </IosListSection>
      {tools ? (
        <>
          <CompareSection tools={tools} isLoose={isLoose} messages={messages} />
          <RangeSection
            tools={tools}
            isLoose={isLoose}
            includePrerelease={includePrerelease}
            locale={locale}
            messages={messages}
          />
          <SortSection tools={tools} isLoose={isLoose} messages={messages} />
        </>
      ) : null}
      <Text className="px-5 text-ios-footnote text-ios-secondary-label">
        {messages["Everything runs on this device. Nothing is uploaded."]}
      </Text>
    </>
  );
}
