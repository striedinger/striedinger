"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { UrlToolkitMessageKey } from "./url-toolkit-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolCopyValueRow } from "../../../../../../components/tools/tool-copy-value-row";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { hasText } from "../../../../../../lib/values";
import { EditableValueRow } from "../web-shared/editable-value-row";
import { getUrlDetails, readUrl } from "./url-tools";

interface UrlParsePanelProps {
  readonly messages: ToolMessages<UrlToolkitMessageKey>;
}

const defaultPorts: Readonly<Record<string, string>> = {
  http: "80",
  https: "443",
  ws: "80",
  wss: "443",
  ftp: "21",
};

export function UrlParsePanel({ messages }: UrlParsePanelProps): React.JSX.Element {
  const [input, setInput] = useState(
    "https://user:secret@xn--mnchen-3ya.example:8443/docs/getting%20started/?lang=de&tag=a&tag=b#install",
  );
  const url = readUrl(input);
  const details = url ? getUrlDetails(url) : undefined;
  const defaultPort = details ? defaultPorts[details.protocol] : undefined;
  const rows: [string, string][] = details
    ? [
        [messages.Protocol, details.protocol],
        [messages.Username, details.username],
        [messages.Password, details.password],
        [messages.Host, details.host],
        [messages.Hostname, details.hostname],
        [
          messages["Unicode hostname"],
          details.unicodeHostname === details.hostname ? "" : details.unicodeHostname,
        ],
        [
          messages.Port,
          details.port ||
            (hasText(defaultPort)
              ? formatMessage(messages["Default ({port})"], { port: defaultPort })
              : ""),
        ],
        [messages.Path, details.pathname],
        [messages.Origin, details.origin === "null" ? "" : details.origin],
        [messages.Fragment, details.hash],
      ]
    : [];

  return (
    <>
      <IosListSection
        className="px-0"
        footer={
          details || !input.trim() ? undefined : (
            <span role="alert" className="text-ios-red">
              {messages["This is not a valid URL."]}
            </span>
          )
        }
      >
        <EditableValueRow
          label={messages.URL}
          value={input}
          invalid={!details && input.trim() !== ""}
          placeholder="https://example.com/path?query=1"
          copyLabel={messages.Copy}
          copiedLabel={messages.Copied}
          onChange={setInput}
        />
      </IosListSection>
      {details ? (
        <>
          <IosListSection className="px-0" label={messages.URL}>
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
          {details.segments.length > 0 ? (
            <IosListSection className="px-0" header={messages["Path segments"]}>
              {details.segments.map(function renderSegment(segment, index) {
                return (
                  <ToolCopyValueRow
                    key={`${String(index)}-${segment}`}
                    label={String(index + 1)}
                    value={segment}
                    monospace
                    copyLabel={messages.Copy}
                    copiedLabel={messages.Copied}
                  />
                );
              })}
            </IosListSection>
          ) : null}
          <IosListSection
            className="px-0"
            header={formatMessage(messages["Query parameters ({count})"], {
              count: details.params.length,
            })}
          >
            {details.params.length === 0 ? (
              <li className="px-4 py-3">
                <Text className="text-ios-subheadline text-ios-secondary-label">
                  {messages["No query parameters."]}
                </Text>
              </li>
            ) : (
              details.params.map(function renderParam(
                [key, value]: readonly [string, string],
                index,
              ) {
                return (
                  <ToolCopyValueRow
                    key={`${String(index)}-${key}`}
                    label={key}
                    value={value}
                    monospace
                    copyLabel={messages.Copy}
                    copiedLabel={messages.Copied}
                  />
                );
              })
            )}
          </IosListSection>
        </>
      ) : null}
    </>
  );
}
