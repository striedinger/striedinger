"use client";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { ScreenshotStudioMessageKey } from "./screenshot-studio-messages";
import type { StudioScene } from "./studio-scene";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { studioAspects, studioFrames, type StudioAspect, type StudioFrame } from "./studio-layout";

const frameLabelKeys = {
  none: "No frame",
  browser: "Browser",
  macos: "macOS window",
  windows: "Windows window",
  phone: "Phone",
  laptop: "Laptop",
} as const satisfies Record<StudioFrame, ScreenshotStudioMessageKey>;

const cutoutLabelKeys = {
  island: "Dynamic Island",
  notch: "Notch",
  none: "None",
} as const satisfies Record<StudioScene["phoneCutout"], ScreenshotStudioMessageKey>;

const themeLabelKeys = {
  light: "Light",
  dark: "Dark",
} as const satisfies Record<StudioScene["frameTheme"], ScreenshotStudioMessageKey>;

function getAspectLabel(aspect: StudioAspect, messages: ToolMessages<ScreenshotStudioMessageKey>) {
  if (aspect === "auto") return messages.Auto;
  if (aspect === "og") return messages["Open Graph (1200 × 630)"];
  return aspect;
}

function formatPoints(value: number) {
  return `${value} pt`;
}

function formatPercent(value: number) {
  return `${value}%`;
}

interface StudioSettingsSectionProps {
  messages: ToolMessages<ScreenshotStudioMessageKey>;
  onChange: (patch: Partial<StudioScene>) => void;
  scene: StudioScene;
}

/** The frame and its options, and the canvas layout: ratio, padding, corners, shadow, and scale. */
export function StudioSettingsSection({ messages, onChange, scene }: StudioSettingsSectionProps) {
  const hasWindowChrome =
    scene.frame === "browser" || scene.frame === "macos" || scene.frame === "windows";
  const hasOwnCorners = scene.frame === "phone" || scene.frame === "laptop";

  return (
    <>
      <IosListSection className="px-0" header={messages.Frame}>
        <ToolSelectRow
          label={messages.Frame}
          value={scene.frame}
          options={studioFrames.map(function createOption(frame) {
            return { value: frame, label: messages[frameLabelKeys[frame]] };
          })}
          onChange={function changeFrame(frame) {
            onChange({ frame });
          }}
        />
        {hasWindowChrome ? (
          <>
            <ToolSelectRow
              label={messages.Appearance}
              value={scene.frameTheme}
              options={(["light", "dark"] as const).map(function createOption(frameTheme) {
                return { value: frameTheme, label: messages[themeLabelKeys[frameTheme]] };
              })}
              onChange={function changeTheme(frameTheme) {
                onChange({ frameTheme });
              }}
            />
            <ToolTextInputRow
              label={scene.frame === "browser" ? messages.Address : messages.Title}
              value={scene.title}
              placeholder={scene.frame === "browser" ? "example.com" : messages.Optional}
              onChange={function changeTitle(title) {
                onChange({ title });
              }}
            />
          </>
        ) : null}
        {scene.frame === "phone" ? (
          <ToolSelectRow
            label={messages.Cutout}
            value={scene.phoneCutout}
            options={(["island", "notch", "none"] as const).map(function createOption(phoneCutout) {
              return { value: phoneCutout, label: messages[cutoutLabelKeys[phoneCutout]] };
            })}
            onChange={function changeCutout(phoneCutout) {
              onChange({ phoneCutout });
            }}
          />
        ) : null}
      </IosListSection>
      <IosListSection className="px-0" header={messages.Layout}>
        <ToolSelectRow
          label={messages["Aspect ratio"]}
          value={scene.aspect}
          options={studioAspects.map(function createOption(aspect) {
            return { value: aspect, label: getAspectLabel(aspect, messages) };
          })}
          onChange={function changeAspect(aspect) {
            onChange({ aspect });
          }}
        />
        {scene.aspect === "auto" ? null : (
          <ToolSliderRow
            label={messages.Scale}
            min={30}
            max={100}
            value={Math.round(scene.scale * 100)}
            formatValue={formatPercent}
            onChange={function changeScale(scale) {
              onChange({ scale: scale / 100 });
            }}
          />
        )}
        <ToolSliderRow
          label={messages.Padding}
          min={0}
          max={240}
          step={4}
          value={scene.padding}
          formatValue={formatPoints}
          onChange={function changePadding(padding) {
            onChange({ padding });
          }}
        />
        {hasOwnCorners ? null : (
          <ToolSliderRow
            label={messages["Corner radius"]}
            min={0}
            max={48}
            value={scene.cornerRadius}
            formatValue={formatPoints}
            onChange={function changeRadius(cornerRadius) {
              onChange({ cornerRadius });
            }}
          />
        )}
        <ToolSliderRow
          label={messages.Shadow}
          min={0}
          max={100}
          value={scene.shadow}
          formatValue={formatPercent}
          onChange={function changeShadow(shadow) {
            onChange({ shadow });
          }}
        />
      </IosListSection>
    </>
  );
}
