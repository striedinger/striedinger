"use client";
import type * as React from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { FormField, FormValues } from "./form-fields";
import type { PdfEditorMessageKey } from "./pdf-editor-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";

interface FormFieldsSectionProps {
  readonly fields: readonly FormField[];
  readonly messages: ToolMessages<PdfEditorMessageKey>;
  readonly onChange: (name: string, value: boolean | string) => void;
  readonly values: FormValues;
}

export function FormFieldsSection({
  fields,
  messages,
  onChange,
  values,
}: FormFieldsSectionProps): React.JSX.Element {
  return (
    <IosListSection className="px-0" header={messages["Form Fields"]}>
      {fields.map(function renderField(field) {
        const value = values[field.name] ?? field.value;
        if (field.kind === "checkbox") {
          return (
            <IosSwitchRow
              key={field.name}
              label={field.name}
              checked={value === true}
              onCheckedChange={function changeChecked(checked) {
                onChange(field.name, checked);
              }}
            />
          );
        }
        if (field.kind === "text") {
          return (
            <ToolTextInputRow
              key={field.name}
              label={field.name}
              value={typeof value === "string" ? value : ""}
              onChange={function changeText(text) {
                onChange(field.name, text);
              }}
            />
          );
        }
        return (
          <ToolSelectRow
            key={field.name}
            label={field.name}
            value={typeof value === "string" ? value : ""}
            options={[
              { label: messages.None, value: "" },
              ...field.options.map(function createOption(option) {
                return { label: option, value: option };
              }),
            ]}
            onChange={function changeSelection(selection) {
              onChange(field.name, selection);
            }}
          />
        );
      })}
    </IosListSection>
  );
}
