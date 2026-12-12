"use client";
import type * as React from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { MockField, MockFieldType } from "./generate-mock-data";
import type { MockDataGeneratorMessageKey } from "./mock-data-generator-messages";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { mockFieldTypes } from "./generate-mock-data";

interface MockFieldEditorProps {
  readonly field: MockField;
  readonly heading: string;
  readonly messages: ToolMessages<MockDataGeneratorMessageKey>;
  readonly onChange: (field: MockField) => void;
  readonly onRemove: () => void;
}

const fieldTypeLabelKeys = {
  sequence: "Sequence number",
  uuid: "UUID",
  firstName: "First name",
  lastName: "Last name",
  fullName: "Full name",
  username: "Username",
  email: "Email",
  phone: "Phone",
  address: "Street address",
  city: "City",
  country: "Country",
  company: "Company",
  jobTitle: "Job title",
  integer: "Integer",
  float: "Decimal",
  price: "Price",
  boolean: "Boolean",
  date: "Date",
  timestamp: "Timestamp",
  product: "Product name",
  color: "Color name",
  url: "URL",
  ipv4: "IPv4 address",
  sentence: "Sentence",
  paragraph: "Paragraph",
  enum: "One of a list",
} as const satisfies Record<MockFieldType, MockDataGeneratorMessageKey>;

const rangedTypes = new Set<MockFieldType>(["integer", "float", "price"]);
const datedTypes = new Set<MockFieldType>(["date", "timestamp"]);

export function MockFieldEditor({
  field,
  heading,
  messages,
  onChange,
  onRemove,
}: MockFieldEditorProps): React.JSX.Element {
  function update(changes: Partial<MockField>) {
    onChange({ ...field, ...changes });
  }

  return (
    <IosListSection
      className="px-0"
      header={
        <span className="flex items-center justify-between gap-3">
          <span className="truncate">{heading}</span>
          <button type="button" className={iosChipButtonClassName} onClick={onRemove}>
            {messages.Remove}
          </button>
        </span>
      }
      footer={field.type === "enum" ? messages["Separate choices with commas."] : undefined}
    >
      <ToolTextInputRow
        label={messages.Name}
        value={field.name}
        monospace
        onChange={function updateName(name) {
          update({ name });
        }}
      />
      <ToolSelectRow
        label={messages.Type}
        value={field.type}
        options={mockFieldTypes.map(function createOption(value) {
          return { value, label: messages[fieldTypeLabelKeys[value]] };
        })}
        onChange={function updateType(type) {
          update({ type });
        }}
      />
      {field.type === "sequence" ? (
        <ToolNumberRow
          label={messages["Start at"]}
          value={field.minimum}
          step={1}
          onChange={function updateStart(minimum) {
            update({ minimum });
          }}
        />
      ) : null}
      {rangedTypes.has(field.type) ? (
        <>
          <ToolNumberRow
            label={messages.Minimum}
            value={field.minimum}
            onChange={function updateMinimum(minimum) {
              update({ minimum });
            }}
          />
          <ToolNumberRow
            label={messages.Maximum}
            value={field.maximum}
            onChange={function updateMaximum(maximum) {
              update({ maximum });
            }}
          />
        </>
      ) : null}
      {datedTypes.has(field.type) ? (
        <>
          <ToolTextInputRow
            label={messages.From}
            type="date"
            value={field.startDate}
            onChange={function updateStartDate(startDate) {
              update({ startDate });
            }}
          />
          <ToolTextInputRow
            label={messages.To}
            type="date"
            value={field.endDate}
            onChange={function updateEndDate(endDate) {
              update({ endDate });
            }}
          />
        </>
      ) : null}
      {field.type === "enum" ? (
        <ToolTextInputRow
          label={messages.Choices}
          value={field.values}
          onChange={function updateValues(values) {
            update({ values });
          }}
        />
      ) : null}
    </IosListSection>
  );
}
