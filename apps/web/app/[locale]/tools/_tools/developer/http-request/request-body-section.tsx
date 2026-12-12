"use client";
import type * as React from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { KeyValueRow } from "../web-shared/key-value-row";
import type { HttpRequestMessageKey } from "./http-request-messages";
import type { BodyType, RequestDraft } from "./request-model";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";
import { KeyValueRowsEditor } from "../web-shared/key-value-rows-editor";
import { bodyTypes } from "./request-model";

interface RequestBodySectionProps {
  readonly draft: RequestDraft;
  readonly isJsonValid: boolean;
  readonly messages: ToolMessages<HttpRequestMessageKey>;
  readonly onChange: (change: Partial<RequestDraft>) => void;
}

const maximumBodyLength = 1_000_000;

export function RequestBodySection({
  draft,
  isJsonValid,
  messages,
  onChange,
}: RequestBodySectionProps): React.JSX.Element {
  const bodyLabels: Readonly<Record<BodyType, string>> = {
    none: messages.None,
    json: messages.JSON,
    form: messages["Form URL-encoded"],
    multipart: messages["Multipart form"],
    raw: messages["Raw text"],
  };
  const showsJsonWarning = draft.bodyType === "json" && draft.body.trim() !== "" && !isJsonValid;

  return (
    <>
      <IosListSection className="px-0">
        <ToolSelectRow
          label={messages["Body type"]}
          value={draft.bodyType}
          options={bodyTypes.map(function toOption(bodyType) {
            return { value: bodyType, label: bodyLabels[bodyType] };
          })}
          onChange={function updateBodyType(bodyType) {
            onChange({ bodyType });
          }}
        />
      </IosListSection>
      {draft.bodyType === "json" || draft.bodyType === "raw" ? (
        <ToolTextPane
          heading={messages.Body}
          value={draft.body}
          {...(draft.bodyType === "json" ? { placeholder: '{ "name": "value" }' } : {})}
          maxLength={maximumBodyLength}
          monospace
          invalid={showsJsonWarning}
          footer={
            showsJsonWarning
              ? messages["This is not valid JSON; it will be sent as written."]
              : draft.bodyType === "raw"
                ? messages["Set the Content-Type header for raw bodies."]
                : undefined
          }
          onChange={function updateBody(body) {
            onChange({ body });
          }}
        />
      ) : null}
      {draft.bodyType === "form" || draft.bodyType === "multipart" ? (
        <KeyValueRowsEditor
          heading={messages["Form fields"]}
          rows={draft.formFields}
          labels={{
            add: messages["Add field"],
            enabled: messages.Enabled,
            key: messages.Name,
            remove: messages.Remove,
            value: messages.Value,
          }}
          onChange={function updateFormFields(formFields: readonly KeyValueRow[]) {
            onChange({ formFields });
          }}
        />
      ) : null}
    </>
  );
}
