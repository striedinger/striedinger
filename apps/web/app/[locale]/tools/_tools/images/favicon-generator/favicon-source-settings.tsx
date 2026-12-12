"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { FaviconGeneratorMessageKey } from "./favicon-generator-messages";
import type { IconDesign, IconFont, IconImage, IconShape } from "./icon-design";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolColorRow } from "../../../../../../components/tools/tool-color-row";
import { ToolFileButton } from "../../../../../../components/tools/tool-file-button";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { formatPercent } from "../generators-shared/format-units";

interface FaviconSourceSettingsProps {
  readonly design: IconDesign;
  readonly fileName: string | undefined;
  readonly image: IconImage | undefined;
  readonly messages: ToolMessages<FaviconGeneratorMessageKey>;
  readonly onChange: (update: Partial<IconDesign>) => void;
  readonly onFiles: (files: readonly File[]) => void;
}

const acceptedImages = "image/png,image/jpeg,image/webp,image/svg+xml,.svg";

export function FaviconSourceSettings<Props extends FaviconSourceSettingsProps>({
  design,
  fileName,
  image,
  messages,
  onChange,
  onFiles,
}: Readonly<Props>): React.JSX.Element {
  return (
    <>
      <IosSegmentedControl<IconDesign["source"]>
        label={messages.Source}
        value={design.source}
        options={[
          { value: "image", label: messages.Image },
          { value: "text", label: messages.Text },
        ]}
        onChange={function changeSource(source) {
          onChange({ source });
        }}
      />
      {design.source === "image" ? (
        <div className="flex items-center justify-between gap-3 rounded-ios-xl bg-ios-grouped-cell px-4 py-3">
          <Text className="min-w-0 truncate text-ios-footnote text-ios-secondary-label">
            {fileName ?? messages["PNG, JPEG, WebP, or SVG. Square images work best."]}
          </Text>
          <ToolFileButton
            accept={acceptedImages}
            label={image ? messages["Choose Another"] : messages["Choose Image"]}
            onFiles={onFiles}
          />
        </div>
      ) : (
        <IosListSection className="px-0">
          <ToolTextInputRow
            label={messages.Text}
            placeholder={messages["Letters or emoji"]}
            value={design.text}
            onChange={function changeText(text) {
              onChange({ text: text.slice(0, 4) });
            }}
          />
          <ToolSelectRow<IconFont>
            label={messages.Font}
            value={design.font}
            options={[
              { value: "system", label: messages.System },
              { value: "serif", label: messages.Serif },
              { value: "rounded", label: messages.Rounded },
              { value: "mono", label: messages.Monospace },
            ]}
            onChange={function changeFont(font) {
              onChange({ font });
            }}
          />
          <IosSwitchRow
            label={messages.Bold}
            checked={design.bold}
            onCheckedChange={function changeBold(bold) {
              onChange({ bold });
            }}
          />
          <ToolColorRow
            label={messages["Text Color"]}
            value={design.textColor}
            onChange={function changeTextColor(textColor) {
              onChange({ textColor });
            }}
          />
        </IosListSection>
      )}
      <IosListSection className="px-0" header={messages.Appearance}>
        <li className="px-4 py-2.5">
          <IosSegmentedControl<IconShape>
            label={messages.Shape}
            value={design.shape}
            options={[
              { value: "square", label: messages.Square },
              { value: "rounded", label: messages.Rounded },
              { value: "circle", label: messages.Circle },
            ]}
            onChange={function changeShape(shape) {
              onChange({ shape });
            }}
          />
        </li>
        <ToolSliderRow
          label={messages.Padding}
          min={0}
          max={40}
          value={Math.round(design.padding * 100)}
          formatValue={formatPercent}
          onChange={function changePadding(padding) {
            onChange({ padding: padding / 100 });
          }}
        />
        <IosSwitchRow
          label={messages["Transparent Background"]}
          checked={design.transparent}
          onCheckedChange={function changeTransparency(transparent) {
            onChange({ transparent });
          }}
        />
        {design.transparent ? null : (
          <ToolColorRow
            label={messages.Background}
            value={design.background}
            onChange={function changeBackground(background) {
              onChange({ background });
            }}
          />
        )}
      </IosListSection>
    </>
  );
}
