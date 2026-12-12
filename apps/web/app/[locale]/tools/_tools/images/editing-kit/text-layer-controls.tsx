"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { useId } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { TextLayerMessageKey } from "./text-layer-messages";
import type { TextAlignment, TextLayer } from "./text-layers";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolColorRow } from "../../../../../../components/tools/tool-color-row";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { formatDegrees, formatPercent } from "./format-values";
import { createFontOptions } from "./text-font-options";

interface TextLayerControlsProps {
  readonly header: string;
  readonly layer: TextLayer;
  readonly messages: ToolMessages<TextLayerMessageKey>;
  readonly onChange: (patch: Partial<TextLayer>) => void;
  readonly onDelete: () => void;
}

export function TextLayerControls({
  header,
  layer,
  messages,
  onChange,
  onDelete,
}: TextLayerControlsProps): React.JSX.Element {
  const textId = useId();

  return (
    <IosListSection className="px-0" header={header}>
      <li className="relative flex flex-col gap-1 px-4 py-2.5 after:absolute after:right-0 after:bottom-0 after:left-4 after:h-px after:scale-y-50 after:bg-ios-separator">
        <Text as="label" htmlFor={textId} className="text-ios-footnote text-ios-secondary-label">
          {messages.Text}
        </Text>
        <textarea
          id={textId}
          rows={2}
          value={layer.text}
          className="w-full resize-none bg-transparent text-ios-body text-ios-label caret-ios-tint outline-none"
          onChange={function changeText(event: {
            readonly currentTarget: { readonly value: string };
          }) {
            onChange({ text: event.currentTarget.value });
          }}
        />
      </li>
      <ToolSelectRow
        label={messages.Font}
        value={layer.fontId}
        options={createFontOptions(messages)}
        onChange={function changeFont(fontId) {
          onChange({ fontId });
        }}
      />
      <IosSwitchRow
        label={messages.Bold}
        checked={layer.bold}
        onCheckedChange={function changeBold(bold) {
          onChange({ bold });
        }}
      />
      <ToolSliderRow
        label={messages["Text Size"]}
        min={1}
        max={40}
        step={0.5}
        value={layer.size}
        formatValue={formatPercent}
        onChange={function changeSize(size) {
          onChange({ size });
        }}
      />
      <ToolColorRow
        label={messages.Color}
        value={layer.color}
        onChange={function changeColor(color) {
          onChange({ color });
        }}
      />
      <ToolSliderRow
        label={messages.Outline}
        min={0}
        max={25}
        value={layer.outlineWidth}
        formatValue={formatPercent}
        onChange={function changeOutline(outlineWidth) {
          onChange({ outlineWidth });
        }}
      />
      {layer.outlineWidth > 0 ? (
        <ToolColorRow
          label={messages["Outline Color"]}
          value={layer.outlineColor}
          onChange={function changeOutlineColor(outlineColor) {
            onChange({ outlineColor });
          }}
        />
      ) : null}
      <IosSwitchRow
        label={messages.Shadow}
        checked={layer.shadow}
        onCheckedChange={function changeShadow(shadow) {
          onChange({ shadow });
        }}
      />
      <li className="relative flex flex-col gap-2 px-4 py-2.5 after:absolute after:right-0 after:bottom-0 after:left-4 after:h-px after:scale-y-50 after:bg-ios-separator">
        <Text as="span" className="text-ios-body text-ios-label">
          {messages.Alignment}
        </Text>
        <IosSegmentedControl<TextAlignment>
          label={messages.Alignment}
          value={layer.align}
          options={[
            { value: "left", label: messages.Left },
            { value: "center", label: messages.Center },
            { value: "right", label: messages.Right },
          ]}
          onChange={function changeAlignment(align) {
            onChange({ align });
          }}
        />
      </li>
      <ToolSliderRow
        label={messages.Rotation}
        min={-180}
        max={180}
        value={layer.rotation}
        formatValue={formatDegrees}
        onChange={function changeRotation(rotation) {
          onChange({ rotation });
        }}
      />
      <li className="flex justify-end px-4 py-2">
        <button type="button" className={iosChipButtonClassName} onClick={onDelete}>
          <span className="text-ios-red">{messages["Delete Text"]}</span>
        </button>
      </li>
    </IosListSection>
  );
}
