"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { useEffect, useId, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { ReadonlyValue } from "../../../../../../lib/values";
import type * as ParseUserAgentModule from "./parse-user-agent";
import type { UserAgentHints } from "./parse-user-agent";
import type { UserAgentParserMessageKey } from "./user-agent-parser-messages";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosGroupedPane } from "../../../../../../components/ios/ios-grouped-pane";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";
import { ToolCopyButton } from "../../../../../../components/tools/tool-copy-button";
import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";
import { consumeResult } from "../../../../../../lib/consume-result";
import { readClientHints } from "./read-client-hints";
import { sampleUserAgents } from "./sample-user-agents";

interface UserAgentParserProps {
  readonly messages: ToolMessages<UserAgentParserMessageKey>;
}

type ParserModule = typeof ParseUserAgentModule;

interface OwnBrowser {
  readonly hints: UserAgentHints | undefined;
  readonly userAgent: string;
}

const maximumUserAgentLength = 4_000;

const deviceTypeKeys: Readonly<Record<string, UserAgentParserMessageKey>> = {
  desktop: "Desktop",
  mobile: "Mobile",
  tablet: "Tablet",
  tv: "TV",
  bot: "Bot",
};

function joinParts(...parts: readonly string[]) {
  return parts.filter(Boolean).join(" ");
}

function orFallback(value: string | undefined, fallback: string) {
  return value === undefined || value === "" ? fallback : value;
}

function formatBrands(brands: Readonly<UserAgentHints["brands"]>) {
  return (brands ?? [])
    .map(function formatBrand({ brand, version }) {
      return `${brand} ${version}`;
    })
    .join(", ");
}

export function UserAgentParser({ messages }: UserAgentParserProps): React.JSX.Element {
  const samplesHeadingId = useId();
  const [parser, setParser] = useState<ParserModule | undefined>();
  const [ownBrowser, setOwnBrowser] = useState<OwnBrowser | undefined>();
  const [input, setInput] = useState("");

  useEffect(function loadParser() {
    let isCurrent = true;
    const userAgent = navigator.userAgent;
    void consumeResult(
      Promise.all([import("./parse-user-agent"), readClientHints()]),
      function storeParser<Parser extends ParserModule, Hints extends UserAgentHints>([
        module,
        hints,
      ]: readonly [Readonly<Parser>, ReadonlyValue<Hints> | undefined]) {
        if (!isCurrent) return;
        setParser(module);
        setOwnBrowser({ hints, userAgent });
        setInput(function keepTypedInput(current) {
          return current || userAgent;
        });
      },
    );
    return function ignoreLateLoad() {
      isCurrent = false;
    };
  }, []);

  const userAgent = input.trim();
  const isOwnBrowser = ownBrowser?.userAgent === userAgent;
  const hints = isOwnBrowser ? ownBrowser.hints : undefined;
  const parsed = parser && userAgent ? parser.parseUserAgent(userAgent, hints) : undefined;
  const unknown = messages.Unknown;
  const deviceTypeKey = parsed ? deviceTypeKeys[parsed.platformType] : undefined;

  return (
    <>
      <ToolTextPane
        heading={messages["User agent"]}
        value={input}
        placeholder={messages["Paste a User-Agent header"]}
        maxLength={maximumUserAgentLength}
        monospace
        size="sm"
        action={
          <ToolCopyButton label={messages.Copy} copiedLabel={messages.Copied} value={userAgent} />
        }
        onChange={setInput}
      />
      <IosGroupedPane heading={messages.Samples} headingId={samplesHeadingId}>
        <fieldset
          aria-labelledby={samplesHeadingId}
          className="flex flex-wrap gap-2 rounded-ios-xl bg-ios-grouped-cell p-3"
        >
          {ownBrowser ? (
            <button
              type="button"
              aria-pressed={isOwnBrowser}
              className={iosChipButtonClassName}
              onClick={function useOwnBrowser() {
                setInput(ownBrowser.userAgent);
              }}
            >
              {messages["Use this browser"]}
            </button>
          ) : null}
          {sampleUserAgents.map(function renderSample(sample) {
            return (
              <button
                key={sample.label}
                type="button"
                aria-pressed={userAgent === sample.value}
                className={iosChipButtonClassName}
                onClick={function useSample() {
                  setInput(sample.value);
                }}
              >
                {sample.label}
              </button>
            );
          })}
        </fieldset>
      </IosGroupedPane>
      {parsed ? (
        <>
          <IosListSection
            className="px-0"
            header={messages["Bot or script"]}
            footer={
              messages[
                "Bot detection matches known crawler names and common keywords, so treat it as a hint."
              ]
            }
          >
            <IosValueRow
              label={messages["Bot or script"]}
              value={
                parsed.bot === undefined
                  ? messages["Likely a person's browser"]
                  : parsed.bot || messages["Unnamed crawler"]
              }
              status={parsed.bot === undefined ? "positive" : "warning"}
            />
          </IosListSection>
          <IosListSection className="px-0" header={messages.Browser}>
            <IosValueRow
              label={messages.Browser}
              value={joinParts(parsed.browserName, parsed.browserVersion) || unknown}
            />
            <IosValueRow
              label={messages.Engine}
              value={joinParts(parsed.engineName, parsed.engineVersion) || unknown}
            />
            <IosValueRow
              label={messages["Operating system"]}
              value={
                joinParts(
                  parsed.osName,
                  parsed.osVersion,
                  parsed.osVersionName ? `(${parsed.osVersionName})` : "",
                ) || unknown
              }
            />
          </IosListSection>
          <IosListSection className="px-0" header={messages.Device}>
            <IosValueRow
              label={messages["Device type"]}
              value={deviceTypeKey ? messages[deviceTypeKey] : parsed.platformType || unknown}
            />
            <IosValueRow label={messages.Vendor} value={parsed.platformVendor || unknown} />
            <IosValueRow label={messages.Model} value={parsed.platformModel || unknown} />
          </IosListSection>
        </>
      ) : null}
      {isOwnBrowser ? (
        <IosListSection
          className="px-0"
          header={messages["Client hints"]}
          footer={
            hints
              ? messages[
                  "Client hints describe this browser only and come from the browser itself, not from the text above."
                ]
              : messages["This browser does not provide User-Agent Client Hints."]
          }
        >
          {hints ? (
            <>
              <IosValueRow
                label={messages.Brands}
                value={orFallback(formatBrands(hints.fullVersionList ?? hints.brands), unknown)}
              />
              <IosValueRow label={messages.Platform} value={orFallback(hints.platform, unknown)} />
              <IosValueRow
                label={messages["Platform version"]}
                value={orFallback(hints.platformVersion, unknown)}
              />
              <IosValueRow
                label={messages.Architecture}
                value={orFallback(hints.architecture, unknown)}
              />
              <IosValueRow label={messages.Bitness} value={orFallback(hints.bitness, unknown)} />
              <IosValueRow label={messages.Model} value={orFallback(hints.model, unknown)} />
              <IosValueRow
                label={messages.Mobile}
                value={(hints.mobile ?? false) ? messages.Yes : messages.No}
              />
            </>
          ) : null}
        </IosListSection>
      ) : null}
      <Text className="px-5 text-ios-footnote text-ios-secondary-label">
        {messages["Everything runs on this device. Nothing is uploaded."]}
      </Text>
    </>
  );
}
