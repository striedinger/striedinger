"use client";
import type * as React from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { LogoPosition, SocialDesign } from "./social-design";
import type { SocialImageMakerMessageKey } from "./social-image-maker-messages";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { ToolColorRow } from "../../../../../../components/tools/tool-color-row";
import { ToolFileButton } from "../../../../../../components/tools/tool-file-button";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { ownKeys } from "../../../../../../lib/values";
import { formatPercent } from "../shared/format-percent";

interface MakerLogoSectionProps {
  readonly design: SocialDesign;
  readonly hasLogo: boolean;
  readonly messages: ToolMessages<SocialImageMakerMessageKey>;
  readonly onChange: (changes: Partial<SocialDesign>) => void;
  readonly onLogo: (file: File | null) => void;
}

const positionLabelKeys = {
  "top-left": "Top Left",
  "top-right": "Top Right",
  "bottom-left": "Bottom Left",
  "bottom-right": "Bottom Right",
} as const satisfies Record<LogoPosition, SocialImageMakerMessageKey>;

export function MakerLogoSection({
  design,
  hasLogo,
  messages,
  onChange,
  onLogo,
}: MakerLogoSectionProps): React.JSX.Element {
  return (
    <>
      <IosListSection className="px-0" header={messages.Logo}>
        <li className="flex min-h-11 items-center gap-2 px-4 py-2">
          <ToolFileButton
            accept="image/*"
            label={messages["Choose Logo"]}
            onFiles={function chooseLogo(files) {
              const [file] = files;
              if (file) onLogo(file);
            }}
          />
          {hasLogo ? (
            <button
              type="button"
              className={iosChipButtonClassName}
              onClick={function removeLogo() {
                onLogo(null);
              }}
            >
              {messages.Remove}
            </button>
          ) : null}
        </li>
        {hasLogo ? (
          <>
            <li className="px-4 py-2.5">
              <IosSegmentedControl
                label={messages.Shape}
                value={design.logoShape}
                options={[
                  { value: "circle", label: messages.Circle },
                  { value: "square", label: messages.Square },
                ]}
                onChange={function updateShape(logoShape) {
                  onChange({ logoShape });
                }}
              />
            </li>
            <ToolSelectRow
              label={messages.Position}
              value={design.logoPosition}
              options={ownKeys(positionLabelKeys).map(function toOption(value) {
                return { value, label: messages[positionLabelKeys[value]] };
              })}
              onChange={function updatePosition(logoPosition) {
                onChange({ logoPosition });
              }}
            />
            <ToolSliderRow
              label={messages["Logo Size"]}
              min={0.5}
              max={2}
              step={0.05}
              value={design.logoScale}
              formatValue={formatPercent}
              onChange={function updateScale(logoScale) {
                onChange({ logoScale });
              }}
            />
          </>
        ) : null}
      </IosListSection>
      <IosListSection className="px-0" header={messages.Badge}>
        <ToolTextInputRow
          label={messages["Badge Text"]}
          placeholder={messages.New}
          value={design.badge}
          onChange={function updateBadge(badge) {
            onChange({ badge });
          }}
        />
        <ToolColorRow
          label={messages["Badge Color"]}
          value={design.badgeColor}
          onChange={function updateBadgeColor(badgeColor) {
            onChange({ badgeColor });
          }}
        />
        <ToolColorRow
          label={messages["Badge Text Color"]}
          value={design.badgeTextColor}
          onChange={function updateBadgeTextColor(badgeTextColor) {
            onChange({ badgeTextColor });
          }}
        />
      </IosListSection>
    </>
  );
}
