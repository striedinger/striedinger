"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { HttpRequestMessageKey } from "./http-request-messages";
import type { HttpResponseResult } from "./send-request";

import { BlobImage } from "../../../../../../components/blob-image";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";
import { ToolCopyButton } from "../../../../../../components/tools/tool-copy-button";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolPreviewSurface } from "../../../../../../components/tools/tool-preview-surface";
import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";
import { hasText } from "../../../../../../lib/values";
import { prettifyBody } from "./send-request";

interface ResponsePanelProps {
  readonly locale: string;
  readonly messages: ToolMessages<HttpRequestMessageKey>;
  readonly response: HttpResponseResult;
}

type BodyView = "pretty" | "raw";

function getStatusTone(status: number) {
  if (status >= 200 && status < 300) return "positive";
  if (status >= 300 && status < 400) return "warning";
  return "negative";
}

export function ResponsePanel<Props extends ResponsePanelProps>({
  locale,
  messages,
  response,
}: Readonly<Props>): React.JSX.Element {
  const [bodyView, setBodyView] = useState<BodyView>("pretty");
  const sizeFormat = new Intl.NumberFormat(locale, {
    maximumFractionDigits: 1,
    notation: "compact",
    style: "unit",
    unit: "byte",
    unitDisplay: "narrow",
  });
  const timeFormat = new Intl.NumberFormat(locale, {
    maximumFractionDigits: 0,
    style: "unit",
    unit: "millisecond",
  });
  const shownBody = bodyView === "pretty" ? prettifyBody(response.body) : response.body;
  const isBinary = !response.body && response.size > 0 && !response.image;

  return (
    <>
      <IosListSection className="px-0" header={messages.Response}>
        <IosValueRow
          label={messages.Status}
          value={`${response.status} ${response.statusText}`.trim()}
          status={getStatusTone(response.status)}
        />
        <IosValueRow
          label={messages.Time}
          value={timeFormat.format(response.durationMilliseconds)}
        />
        <IosValueRow label={messages.Size} value={sizeFormat.format(response.size)} />
        {response.contentType ? (
          <IosValueRow label="Content-Type" value={response.contentType} monospaceValue />
        ) : null}
      </IosListSection>
      {hasText(response.redirectedTo) ? (
        <Text className="px-5 text-ios-footnote break-all text-ios-secondary-label">
          {formatMessage(messages["Redirected to {url}"], { url: response.redirectedTo })}
        </Text>
      ) : null}
      {response.image ? (
        <ToolPreviewSurface className="min-h-40">
          <BlobImage
            alt={messages.Preview}
            blob={response.image}
            className="max-h-96 max-w-full object-contain"
          />
        </ToolPreviewSurface>
      ) : null}
      {response.body ? (
        <>
          <IosSegmentedControl
            label={messages.Body}
            value={bodyView}
            options={[
              { value: "pretty", label: messages.Pretty },
              { value: "raw", label: messages.Raw },
            ]}
            onChange={setBodyView}
          />
          <ToolTextPane
            heading={messages.Body}
            value={shownBody}
            monospace
            size="lg"
            action={
              <ToolCopyButton
                label={messages.Copy}
                copiedLabel={messages.Copied}
                value={shownBody}
              />
            }
            footer={
              response.bodyTruncated
                ? messages["The response is longer than shown; only the first part is displayed."]
                : undefined
            }
          />
        </>
      ) : null}
      {isBinary ? (
        <Text className="px-5 text-ios-footnote text-ios-secondary-label">
          {messages["This response is binary and cannot be shown as text."]}
        </Text>
      ) : null}
      {response.headers.length > 0 ? (
        <IosListSection className="px-0" header={messages.Headers}>
          {response.headers.map(function renderHeader([name, value]: readonly [string, string]) {
            return (
              <IosValueRow key={name} label={name} value={value} monospaceLabel monospaceValue />
            );
          })}
        </IosListSection>
      ) : null}
    </>
  );
}
