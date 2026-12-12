"use client";
import type * as React from "react";

import { cn } from "@workspace/ui/lib/utils";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { StandardFontFamily } from "../documents-shared/pdf-css-fonts";
import type { EditorObject } from "./editor-objects";
import type { PdfEditorMessageKey } from "./pdf-editor-messages";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolColorRow } from "../../../../../../components/tools/tool-color-row";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";
import { isWinAnsiText } from "../documents-shared/win-ansi";

interface ObjectInspectorProps {
  readonly messages: ToolMessages<PdfEditorMessageKey>;
  readonly object: EditorObject;
  readonly onChange: (object: EditorObject) => void;
  readonly onDelete: () => void;
}

function formatPoints(value: number) {
  return `${value} pt`;
}

export function ObjectInspector({
  messages,
  object,
  onChange,
  onDelete,
}: ObjectInspectorProps): React.JSX.Element {
  return (
    <section className="flex flex-col gap-3" aria-label={messages["Selected Item"]}>
      {object.kind === "text" ? (
        <ToolTextPane
          heading={messages.Text}
          size="sm"
          value={object.text}
          footer={
            isWinAnsiText(object.text)
              ? undefined
              : messages[
                  "This text uses characters the standard PDF fonts lack, so it is saved as an image of the text."
                ]
          }
          onChange={function changeText(text) {
            onChange({ ...object, text });
          }}
        />
      ) : null}
      {object.kind === "note" ? (
        <ToolTextPane
          heading={messages["Comment Text"]}
          size="sm"
          value={object.text}
          footer={messages["Comments are saved as PDF notes that readers can open in any viewer."]}
          onChange={function changeNote(text) {
            onChange({ ...object, text });
          }}
        />
      ) : null}
      <IosListSection className="px-0" header={messages["Selected Item"]}>
        {"color" in object ? (
          <ToolColorRow
            label={messages.Color}
            value={object.color}
            onChange={function changeColor(color) {
              onChange({ ...object, color });
            }}
          />
        ) : null}
        {object.kind === "text" ? (
          <>
            <ToolSelectRow<StandardFontFamily>
              label={messages.Font}
              value={object.family}
              options={[
                { label: messages.Helvetica, value: "helvetica" },
                { label: messages.Times, value: "times" },
                { label: messages.Courier, value: "courier" },
              ]}
              onChange={function changeFamily(family) {
                onChange({ ...object, family });
              }}
            />
            <ToolSliderRow
              label={messages["Font Size"]}
              min={6}
              max={96}
              value={Math.round(object.size)}
              formatValue={formatPoints}
              onChange={function changeSize(size) {
                onChange({ ...object, size });
              }}
            />
            <IosSwitchRow
              label={messages.Bold}
              checked={object.bold}
              onCheckedChange={function changeBold(bold) {
                onChange({ ...object, bold });
              }}
            />
            <IosSwitchRow
              label={messages.Italic}
              checked={object.italic}
              onCheckedChange={function changeItalic(italic) {
                onChange({ ...object, italic });
              }}
            />
          </>
        ) : null}
        {"lineWidth" in object ? (
          <ToolSliderRow
            label={messages["Line Width"]}
            min={0.5}
            max={12}
            step={0.5}
            value={object.lineWidth}
            formatValue={formatPoints}
            onChange={function changeLineWidth(lineWidth) {
              onChange({ ...object, lineWidth });
            }}
          />
        ) : null}
      </IosListSection>
      <div className="flex px-4">
        <button
          type="button"
          className={cn(iosChipButtonClassName, "text-ios-red")}
          onClick={onDelete}
        >
          {messages.Delete}
        </button>
      </div>
    </section>
  );
}
