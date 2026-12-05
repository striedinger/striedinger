"use client";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { FormField, FormValues } from "./form-fields";
import type { PdfEditorMessageKey } from "./pdf-editor-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";

interface FormFieldsSectionProps {
  fields: readonly FormField[];
  messages: ToolMessages<PdfEditorMessageKey>;
  onChange: (name: string, value: boolean | string) => void;
  values: FormValues;
}

/** Every fillable field of the PDF's form, filled with the pdf-lib form API when saved. */
export function FormFieldsSection({ fields, messages, onChange, values }: FormFieldsSectionProps) {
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
