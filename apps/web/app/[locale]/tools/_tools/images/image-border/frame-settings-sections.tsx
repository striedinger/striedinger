"use client";
import type * as React from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { FrameCanvasAspect, FrameSettings } from "./frame-layout";
import type { ImageBorderMessageKey } from "./image-border-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolColorRow } from "../../../../../../components/tools/tool-color-row";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { formatPercent } from "../editing-kit/format-values";
import { frameCanvasAspects } from "./frame-layout";

interface FrameSettingsSectionsProps {
  readonly messages: ToolMessages<ImageBorderMessageKey>;
  readonly onChange: (settings: FrameSettings) => void;
  readonly settings: FrameSettings;
}

export function FrameSettingsSections({
  messages,
  onChange,
  settings,
}: FrameSettingsSectionsProps): React.JSX.Element {
  function update(patch: Partial<FrameSettings>) {
    onChange({ ...settings, ...patch });
  }

  return (
    <>
      <IosListSection className="px-0" header={messages.Frame}>
        <ToolSliderRow
          label={messages.Padding}
          min={0}
          max={40}
          step={0.5}
          value={settings.padding}
          formatValue={formatPercent}
          onChange={function changePadding(padding) {
            update({ padding });
          }}
        />
        <ToolSliderRow
          label={messages["Border Width"]}
          min={0}
          max={20}
          step={0.25}
          value={settings.borderWidth}
          formatValue={formatPercent}
          onChange={function changeBorderWidth(borderWidth) {
            update({ borderWidth });
          }}
        />
        {settings.borderWidth > 0 ? (
          <ToolColorRow
            label={messages["Border Color"]}
            value={settings.borderColor}
            onChange={function changeBorderColor(borderColor) {
              update({ borderColor });
            }}
          />
        ) : null}
        <IosSwitchRow
          label={messages["Circle Crop"]}
          checked={settings.circle}
          onCheckedChange={function changeCircle(circle) {
            update({ circle });
          }}
        />
        {settings.circle ? null : (
          <ToolSliderRow
            label={messages["Corner Radius"]}
            min={0}
            max={50}
            step={0.5}
            value={settings.cornerRadius}
            formatValue={formatPercent}
            onChange={function changeRadius(cornerRadius) {
              update({ cornerRadius });
            }}
          />
        )}
      </IosListSection>
      <IosListSection className="px-0" header={messages.Shadow}>
        <IosSwitchRow
          label={messages.Shadow}
          checked={settings.shadow}
          onCheckedChange={function changeShadow(shadow) {
            update({ shadow });
          }}
        />
        {settings.shadow ? (
          <>
            <ToolSliderRow
              label={messages["Shadow Blur"]}
              min={0}
              max={25}
              step={0.5}
              value={settings.shadowBlur}
              formatValue={formatPercent}
              onChange={function changeBlur(shadowBlur) {
                update({ shadowBlur });
              }}
            />
            <ToolSliderRow
              label={messages["Horizontal Offset"]}
              min={-15}
              max={15}
              step={0.5}
              value={settings.shadowOffsetX}
              formatValue={formatPercent}
              onChange={function changeOffsetX(shadowOffsetX) {
                update({ shadowOffsetX });
              }}
            />
            <ToolSliderRow
              label={messages["Vertical Offset"]}
              min={-15}
              max={15}
              step={0.5}
              value={settings.shadowOffsetY}
              formatValue={formatPercent}
              onChange={function changeOffsetY(shadowOffsetY) {
                update({ shadowOffsetY });
              }}
            />
            <ToolSliderRow
              label={messages.Opacity}
              min={0}
              max={100}
              value={settings.shadowOpacity}
              formatValue={formatPercent}
              onChange={function changeOpacity(shadowOpacity) {
                update({ shadowOpacity });
              }}
            />
            <ToolColorRow
              label={messages["Shadow Color"]}
              value={settings.shadowColor}
              onChange={function changeShadowColor(shadowColor) {
                update({ shadowColor });
              }}
            />
          </>
        ) : null}
      </IosListSection>
      <IosListSection className="px-0" header={messages.Canvas}>
        <ToolSelectRow<FrameCanvasAspect>
          label={messages["Canvas Shape"]}
          value={settings.canvasAspect}
          options={frameCanvasAspects.map(function createOption(value) {
            return { value, label: value === "fit" ? messages.Fit : value };
          })}
          onChange={function changeAspect(canvasAspect) {
            update({ canvasAspect });
          }}
        />
        <IosSwitchRow
          label={messages["Transparent Background"]}
          checked={settings.transparentBackground}
          onCheckedChange={function changeTransparency(transparentBackground) {
            update({ transparentBackground });
          }}
        />
        {settings.transparentBackground ? null : (
          <ToolColorRow
            label={messages["Background Color"]}
            value={settings.background}
            onChange={function changeBackground(background) {
              update({ background });
            }}
          />
        )}
      </IosListSection>
    </>
  );
}
