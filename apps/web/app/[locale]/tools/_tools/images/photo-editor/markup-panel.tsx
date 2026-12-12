"use client";
import type * as React from "react";

import { UndoIcon } from "@workspace/icons/undo-icon";
import { cn } from "@workspace/ui/lib/utils";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { TextLayer } from "../editing-kit/text-layers";
import type { Stroke } from "./photo-edit-state";
import type { PhotoEditorMessageKey } from "./photo-editor-messages";
import type { MarkupTool } from "./photo-preview";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { ToolColorRow } from "../../../../../../components/tools/tool-color-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { TextLayerControls } from "../editing-kit/text-layer-controls";

interface MarkupPanelProps {
  readonly brush: Pick<Stroke, "color" | "width">;
  readonly canRedo: boolean;
  readonly canUndo: boolean;
  readonly hasMarkup: boolean;
  readonly messages: ToolMessages<PhotoEditorMessageKey>;
  readonly onAddText: () => void;
  readonly onBrushChange: (brush: Pick<Stroke, "color" | "width">) => void;
  readonly onClear: () => void;
  readonly onDeleteText: (id: string) => void;
  readonly onRedo: () => void;
  readonly onTextChange: (id: string, patch: Partial<TextLayer>) => void;
  readonly onToolChange: (tool: MarkupTool) => void;
  readonly onUndo: () => void;
  readonly selectedText: TextLayer | undefined;
  readonly tool: MarkupTool;
}

export function MarkupPanel({
  brush,
  canRedo,
  canUndo,
  hasMarkup,
  messages,
  onAddText,
  onBrushChange,
  onClear,
  onDeleteText,
  onRedo,
  onTextChange,
  onToolChange,
  onUndo,
  selectedText,
  tool,
}: MarkupPanelProps): React.JSX.Element {
  return (
    <>
      <div className="flex items-center gap-2">
        <IosSegmentedControl<MarkupTool>
          className="flex-1"
          label={messages["Markup Tool"]}
          value={tool}
          options={[
            { value: "draw", label: messages.Draw },
            { value: "text", label: messages.Text },
          ]}
          onChange={onToolChange}
        />
        <button
          type="button"
          aria-label={messages.Undo}
          disabled={!canUndo}
          className={cn(iosChipButtonClassName, "[&_svg]:size-4.5")}
          onClick={onUndo}
        >
          <UndoIcon aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label={messages.Redo}
          disabled={!canRedo}
          className={cn(iosChipButtonClassName, "[&_svg]:size-4.5 [&_svg]:-scale-x-100")}
          onClick={onRedo}
        >
          <UndoIcon aria-hidden="true" />
        </button>
      </div>
      {tool === "draw" ? (
        <IosListSection className="px-0" footer={messages["Drag on the photo to draw."]}>
          <ToolColorRow
            label={messages.Color}
            value={brush.color}
            onChange={function changeColor(color) {
              onBrushChange({ ...brush, color });
            }}
          />
          <ToolSliderRow
            label={messages["Brush Size"]}
            min={0.2}
            max={8}
            step={0.1}
            value={brush.width}
            onChange={function changeWidth(width) {
              onBrushChange({ ...brush, width });
            }}
          />
        </IosListSection>
      ) : (
        <IosListSection
          className="px-0"
          footer={messages["Drag text to move it, or select it to edit."]}
        >
          <li className="flex px-4 py-2.5">
            <button type="button" className={iosChipButtonClassName} onClick={onAddText}>
              {messages["Add Text"]}
            </button>
          </li>
        </IosListSection>
      )}
      {tool === "text" && selectedText ? (
        <TextLayerControls
          header={messages["Selected Text"]}
          layer={selectedText}
          messages={messages}
          onChange={function changeSelectedText(patch) {
            onTextChange(selectedText.id, patch);
          }}
          onDelete={function deleteSelectedText() {
            onDeleteText(selectedText.id);
          }}
        />
      ) : null}
      {hasMarkup ? (
        <div className="flex justify-end">
          <button type="button" className={iosChipButtonClassName} onClick={onClear}>
            <span className="text-ios-red">{messages["Clear Markup"]}</span>
          </button>
        </div>
      ) : null}
    </>
  );
}
