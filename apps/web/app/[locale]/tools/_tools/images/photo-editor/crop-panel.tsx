"use client";
import type * as React from "react";

import { cn } from "@workspace/ui/lib/utils";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { PhotoEditorMessageKey } from "./photo-editor-messages";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { formatDegrees } from "../editing-kit/format-values";
import { cropAspectIds, type CropAspectId } from "./photo-edit-state";

interface CropPanelProps {
  readonly aspect: CropAspectId;
  readonly messages: ToolMessages<PhotoEditorMessageKey>;
  readonly onAspectChange: (aspect: CropAspectId) => void;
  readonly onFlip: (axis: "x" | "y") => void;
  readonly onResetCrop: () => void;
  readonly onRotate: (direction: 1 | -1) => void;
  readonly onStraightenChange: (degrees: number) => void;
  readonly straighten: number;
}

const chipRowClassName =
  "relative flex flex-wrap gap-2 px-4 py-3 not-last:after:absolute not-last:after:right-0 not-last:after:bottom-0 not-last:after:left-4 not-last:after:h-px not-last:after:scale-y-50 not-last:after:bg-ios-separator";

export function CropPanel({
  aspect,
  messages,
  onAspectChange,
  onFlip,
  onResetCrop,
  onRotate,
  onStraightenChange,
  straighten,
}: CropPanelProps): React.JSX.Element {
  return (
    <>
      <IosListSection
        className="px-0"
        header={messages["Aspect Ratio"]}
        footer={
          messages["Drag the corners to crop. Straightening zooms in so no empty corners show."]
        }
      >
        <li className={chipRowClassName}>
          {cropAspectIds.map(function renderAspect(id) {
            const isSelected = id === aspect;
            return (
              <button
                key={id}
                type="button"
                aria-pressed={isSelected}
                className={cn(iosChipButtonClassName, isSelected && "bg-ios-tint text-white")}
                onClick={function selectAspect() {
                  onAspectChange(id);
                }}
              >
                {id === "free" ? messages.Free : id === "original" ? messages.Original : id}
              </button>
            );
          })}
        </li>
        <li className="flex justify-end px-4 py-2">
          <button type="button" className={iosChipButtonClassName} onClick={onResetCrop}>
            {messages["Reset Crop"]}
          </button>
        </li>
      </IosListSection>
      <IosListSection className="px-0" header={messages["Rotate and Flip"]}>
        <li className={chipRowClassName}>
          <button
            type="button"
            className={iosChipButtonClassName}
            onClick={function rotateLeft() {
              onRotate(-1);
            }}
          >
            {messages["Rotate Left"]}
          </button>
          <button
            type="button"
            className={iosChipButtonClassName}
            onClick={function rotateRight() {
              onRotate(1);
            }}
          >
            {messages["Rotate Right"]}
          </button>
          <button
            type="button"
            className={iosChipButtonClassName}
            onClick={function flipHorizontally() {
              onFlip("x");
            }}
          >
            {messages["Flip Horizontal"]}
          </button>
          <button
            type="button"
            className={iosChipButtonClassName}
            onClick={function flipVertically() {
              onFlip("y");
            }}
          >
            {messages["Flip Vertical"]}
          </button>
        </li>
        <ToolSliderRow
          label={messages.Straighten}
          min={-45}
          max={45}
          step={0.5}
          value={straighten}
          formatValue={formatDegrees}
          onChange={onStraightenChange}
        />
      </IosListSection>
    </>
  );
}
