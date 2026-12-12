"use client";
import type * as React from "react";

import { cn } from "@workspace/ui/lib/utils";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { UrlToolkitMessageKey } from "./url-toolkit-messages";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosGroupedPane } from "../../../../../../components/ios/ios-grouped-pane";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolCopyValueRow } from "../../../../../../components/tools/tool-copy-value-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { hasText } from "../../../../../../lib/values";
import { EditableValueRow } from "../web-shared/editable-value-row";
import { buildUtmUrl, utmFields, type UtmField, type UtmValues } from "./url-tools";

interface UtmBuilderPanelProps {
  readonly messages: ToolMessages<UrlToolkitMessageKey>;
}

const fieldLabelKeys = {
  source: "Campaign source",
  medium: "Campaign medium",
  campaign: "Campaign name",
  term: "Campaign term",
  content: "Campaign content",
  id: "Campaign ID",
} as const satisfies Record<UtmField, UrlToolkitMessageKey>;

const fieldPlaceholders: Readonly<Record<UtmField, string>> = {
  source: "newsletter",
  medium: "email",
  campaign: "spring_sale",
  term: "running+shoes",
  content: "header_link",
  id: "abc.123",
};

const presets = [
  { label: "Newsletter", source: "newsletter", medium: "email" },
  { label: "Facebook", source: "facebook", medium: "social" },
  { label: "Instagram", source: "instagram", medium: "social" },
  { label: "X", source: "x", medium: "social" },
  { label: "LinkedIn", source: "linkedin", medium: "social" },
  { label: "Google Ads", source: "google", medium: "cpc" },
  { label: "QR code", source: "qr", medium: "offline" },
] as const;

function isTranslatedPreset(label: string): label is "Newsletter" | "QR code" {
  return label === "Newsletter" || label === "QR code";
}

export function UtmBuilderPanel({ messages }: UtmBuilderPanelProps): React.JSX.Element {
  const [baseUrl, setBaseUrl] = useState("https://example.com/pricing");
  const [values, setValues] = useState<UtmValues>({
    source: "newsletter",
    medium: "email",
    campaign: "spring_sale",
    term: "",
    content: "",
    id: "",
  });
  const tagged = buildUtmUrl(baseUrl, values);

  return (
    <>
      <IosListSection
        className="px-0"
        footer={
          hasText(tagged) || !baseUrl.trim() ? undefined : (
            <span role="alert" className="text-ios-red">
              {messages["This is not a valid URL."]}
            </span>
          )
        }
      >
        <EditableValueRow
          label={messages["Website URL"]}
          value={baseUrl}
          invalid={!hasText(tagged) && baseUrl.trim() !== ""}
          copyLabel={messages.Copy}
          copiedLabel={messages.Copied}
          onChange={setBaseUrl}
        />
      </IosListSection>
      <IosGroupedPane heading={messages.Presets} headingId="utm-presets-heading">
        <fieldset
          aria-labelledby="utm-presets-heading"
          className="flex flex-wrap gap-2 rounded-ios-xl bg-ios-grouped-cell p-3"
        >
          {presets.map(function renderPreset(preset) {
            const isActive = values.source === preset.source && values.medium === preset.medium;
            return (
              <button
                key={preset.label}
                type="button"
                aria-pressed={isActive}
                className={cn(
                  iosChipButtonClassName,
                  isActive && "bg-ios-tint text-white dark:text-black",
                )}
                onClick={function applyPreset() {
                  setValues(function updateValues(current) {
                    return { ...current, source: preset.source, medium: preset.medium };
                  });
                }}
              >
                {isTranslatedPreset(preset.label) ? messages[preset.label] : preset.label}
              </button>
            );
          })}
        </fieldset>
      </IosGroupedPane>
      <IosListSection
        className="px-0"
        footer={messages["Source, medium, and campaign are the fields analytics tools rely on."]}
      >
        {utmFields.map(function renderField(field) {
          return (
            <ToolTextInputRow
              key={field}
              label={messages[fieldLabelKeys[field]]}
              value={values[field]}
              placeholder={fieldPlaceholders[field]}
              monospace
              onChange={function updateField(value) {
                setValues(function updateValues(current) {
                  return { ...current, [field]: value };
                });
              }}
            />
          );
        })}
      </IosListSection>
      <IosListSection className="px-0">
        <ToolCopyValueRow
          label={messages["Tagged URL"]}
          value={tagged ?? ""}
          monospace
          copyLabel={messages.Copy}
          copiedLabel={messages.Copied}
        />
      </IosListSection>
    </>
  );
}
