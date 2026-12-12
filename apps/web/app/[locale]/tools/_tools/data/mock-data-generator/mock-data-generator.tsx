"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { SqlDialect } from "../shared/write-sql";
import type { MockDataRequest, MockField, MockOutputFormat } from "./generate-mock-data";
import type { MockDataGeneratorMessageKey } from "./mock-data-generator-messages";
import type { MockPreset } from "./mock-presets";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { getNumberFormat } from "../../../../../../lib/intl-cache";
import { useDebouncedValue } from "../../../../../../lib/tools/use-debounced-value";
import { DataOutputPane } from "../shared/data-output-pane";
import { getOutputLabels } from "../shared/text-source-messages";
import { useWorkerComputation } from "../shared/use-worker-computation";
import { sqlDialects } from "../shared/write-sql";
import { maximumMockRows, mockOutputFormats } from "./generate-mock-data";
import { MockFieldEditor } from "./mock-field-editor";
import { createMockField, createPresetFields, mockPresets } from "./mock-presets";

interface MockDataGeneratorProps {
  readonly locale: string;
  readonly messages: ToolMessages<MockDataGeneratorMessageKey>;
}

const presetLabelKeys = {
  users: "Users",
  orders: "Orders",
  products: "Products",
  posts: "Posts",
} as const satisfies Record<MockPreset, MockDataGeneratorMessageKey>;

const sqlDialectLabels: Readonly<Record<SqlDialect, string>> = {
  postgresql: "PostgreSQL",
  mysql: "MySQL",
  sqlite: "SQLite",
  sqlserver: "SQL Server",
};

const outputExtensions: Readonly<Record<MockOutputFormat, string>> = {
  json: "json",
  ndjson: "ndjson",
  csv: "csv",
  sql: "sql",
  typescript: "ts",
};

const outputMimeTypes: Readonly<Record<MockOutputFormat, string>> = {
  json: "application/json",
  ndjson: "application/x-ndjson",
  csv: "text/csv",
  sql: "application/sql",
  typescript: "text/plain",
};

const maximumFields = 60;
const initialFields = createPresetFields("users", 0);

function createMockWorker() {
  return new Worker(new URL("./mock-data-generator-worker.ts", import.meta.url), {
    type: "module",
  });
}

async function loadGenerateMockData() {
  return (await import("./generate-mock-data")).generateMockData;
}

function toFiniteNumber(value: number, fallback: number) {
  return Number.isFinite(value) ? value : fallback;
}

function sanitizeField(field: MockField): MockField {
  return {
    ...field,
    minimum: toFiniteNumber(field.minimum, 0),
    maximum: toFiniteNumber(field.maximum, 0),
  };
}

function createSeed() {
  return Math.floor(Math.random() * 1_000_000);
}

export function MockDataGenerator({ locale, messages }: MockDataGeneratorProps): React.JSX.Element {
  const [fields, setFields] = useState<MockField[]>(initialFields);
  const [nextId, setNextId] = useState(initialFields.length);
  const [rowCount, setRowCount] = useState(25);
  const [seed, setSeed] = useState(42);
  const [format, setFormat] = useState<MockOutputFormat>("json");
  const [sqlDialect, setSqlDialect] = useState<SqlDialect>("postgresql");
  const [tableName, setTableName] = useState("mock_data");
  const numberFormat = getNumberFormat(locale, {});
  const boundedRowCount = Math.min(
    maximumMockRows,
    Math.max(1, Math.floor(toFiniteNumber(rowCount, 1))),
  );
  const debouncedRequest = useDebouncedValue<MockDataRequest | null>(
    fields.length > 0
      ? {
          fields: fields.map(function mapSanitizeField(entryValue) {
            return sanitizeField(entryValue);
          }),
          format,
          rowCount: boundedRowCount,
          seed: Math.floor(toFiniteNumber(seed, 0)),
          sqlDialect,
          tableName: tableName.trim() || "mock_data",
        }
      : null,
    250,
  );
  const { failed, isPending, response } = useWorkerComputation<MockDataRequest, string>({
    createWorker: createMockWorker,
    loadFallback: loadGenerateMockData,
    request: debouncedRequest,
  });

  function loadPreset(preset: MockPreset) {
    const presetFields = createPresetFields(preset, nextId);
    setFields(presetFields);
    setNextId(nextId + presetFields.length);
    setTableName(preset);
  }

  function replaceField(next: MockField) {
    setFields(
      fields.map(function replace(current) {
        return current.id === next.id ? next : current;
      }),
    );
  }

  function addField() {
    setFields([...fields, createMockField(nextId, `field_${fields.length + 1}`, "sentence")]);
    setNextId(nextId + 1);
  }

  const formatLabels: Readonly<Record<MockOutputFormat, string>> = {
    json: "JSON",
    ndjson: "NDJSON",
    csv: "CSV",
    sql: messages["SQL INSERT"],
    typescript: messages["TypeScript array"],
  };

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-1.5">
        <Text as="h2" className="px-5 text-ios-subheadline font-semibold text-ios-secondary-label">
          {messages.Presets}
        </Text>
        <div className="flex flex-wrap gap-2 px-5">
          {mockPresets.map(function renderPreset(preset) {
            return (
              <button
                key={preset}
                type="button"
                className={iosChipButtonClassName}
                onClick={function choosePreset() {
                  loadPreset(preset);
                }}
              >
                {messages[presetLabelKeys[preset]]}
              </button>
            );
          })}
        </div>
      </section>
      <IosListSection
        className="px-0"
        header={messages.Settings}
        footer={`${formatMessage(messages["Up to {count} rows."], {
          count: numberFormat.format(maximumMockRows),
        })} ${messages["The same seed always produces the same data."]}`}
      >
        <ToolNumberRow
          label={messages.Rows}
          value={rowCount}
          min={1}
          max={maximumMockRows}
          step={1}
          onChange={setRowCount}
        />
        <ToolNumberRow label={messages.Seed} value={seed} step={1} onChange={setSeed} />
        <li className="flex justify-end px-4 py-2">
          <button
            type="button"
            className={iosChipButtonClassName}
            onClick={function chooseNewSeed() {
              setSeed(createSeed());
            }}
          >
            {messages["New Seed"]}
          </button>
        </li>
        <ToolSelectRow
          label={messages.Format}
          value={format}
          options={mockOutputFormats.map(function createOption(value) {
            return { value, label: formatLabels[value] };
          })}
          onChange={setFormat}
        />
        {format === "sql" ? (
          <>
            <ToolSelectRow
              label={messages["SQL dialect"]}
              value={sqlDialect}
              options={sqlDialects.map(function createOption(value) {
                return { value, label: sqlDialectLabels[value] };
              })}
              onChange={setSqlDialect}
            />
            <ToolTextInputRow
              label={messages["Table name"]}
              value={tableName}
              monospace
              onChange={setTableName}
            />
          </>
        ) : null}
      </IosListSection>
      <section className="flex flex-col gap-2">
        <Text as="h2" className="px-5 text-ios-subheadline font-semibold text-ios-secondary-label">
          {messages.Fields}
        </Text>
        <div className="grid items-start gap-2 md:grid-cols-2 md:gap-x-5 xl:grid-cols-3">
          {fields.map(function renderField(field, index) {
            return (
              <MockFieldEditor
                key={field.id}
                field={field}
                heading={formatMessage(messages["Field {number}"], { number: index + 1 })}
                messages={messages}
                onChange={replaceField}
                onRemove={function removeField() {
                  setFields(
                    fields.filter(function keep(current) {
                      return current.id !== field.id;
                    }),
                  );
                }}
              />
            );
          })}
        </div>
        <div className="flex items-center gap-3 px-5">
          <button
            type="button"
            disabled={fields.length >= maximumFields}
            className={iosChipButtonClassName}
            onClick={addField}
          >
            {messages["Add Field"]}
          </button>
          {fields.length === 0 ? (
            <Text
              as="span"
              aria-live="polite"
              className="text-ios-footnote text-ios-secondary-label"
            >
              {messages["Add at least one field."]}
            </Text>
          ) : null}
        </div>
      </section>
      <DataOutputPane
        heading={messages.Output}
        value={fields.length > 0 && !failed ? (response ?? "") : ""}
        isPending={isPending}
        locale={locale}
        fileName={`${tableName.trim() || "mock_data"}.${outputExtensions[format]}`}
        mimeType={outputMimeTypes[format]}
        footer={
          failed
            ? messages["Something went wrong. Try again."]
            : messages["Everything runs on this device. Nothing is uploaded."]
        }
        labels={getOutputLabels(messages)}
      />
    </div>
  );
}
