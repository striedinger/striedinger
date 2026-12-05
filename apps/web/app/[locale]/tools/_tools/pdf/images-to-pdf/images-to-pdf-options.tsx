"use client";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { ImagesToPdfMessageKey } from "./images-to-pdf-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import {
  imagePageSizes,
  type ImageFit,
  type ImagePageOrientation,
  type ImagePageSize,
} from "./image-page-layout";

/** Margin choices in points: none, a quarter inch, half an inch, and an inch. */
export const marginChoices = { none: 0, small: 18, medium: 36, large: 72 } as const;

type MarginChoice = keyof typeof marginChoices;

export interface ImagesToPdfSettings {
  compress: boolean;
  fileName: string;
  fit: ImageFit;
  margin: MarginChoice;
  orientation: ImagePageOrientation;
  pageSize: ImagePageSize;
  quality: number;
}

interface ImagesToPdfOptionsProps {
  messages: ToolMessages<ImagesToPdfMessageKey>;
  onChange: (changes: Partial<ImagesToPdfSettings>) => void;
  settings: ImagesToPdfSettings;
}

const translatedPageSizes: Partial<Record<ImagePageSize, ImagesToPdfMessageKey>> = {
  Legal: "Legal",
  Letter: "Letter",
  Tabloid: "Tabloid",
  fit: "Fit to image",
};

function formatPercent(value: number) {
  return `${value}%`;
}

/** Page size, orientation, margins, placement, compression, and file name settings. */
export function ImagesToPdfOptions({ messages, onChange, settings }: ImagesToPdfOptionsProps) {
  const isPaper = settings.pageSize !== "fit";

  return (
    <>
      <IosListSection
        className="px-0"
        header={messages.Options}
        footer={
          isPaper
            ? messages[
                "Fit shows each image whole. Fill covers the page inside the margins and crops the edges."
              ]
            : undefined
        }
      >
        <ToolSelectRow
          label={messages["Page size"]}
          value={settings.pageSize}
          options={imagePageSizes.map(function createOption(size) {
            const key = translatedPageSizes[size];
            return { value: size, label: key ? messages[key] : size };
          })}
          onChange={function changePageSize(pageSize) {
            onChange({ pageSize });
          }}
        />
        <ToolSelectRow
          label={messages.Margins}
          value={settings.margin}
          options={[
            { value: "none", label: messages.None },
            { value: "small", label: messages.Small },
            { value: "medium", label: messages.Medium },
            { value: "large", label: messages.Large },
          ]}
          onChange={function changeMargin(margin) {
            onChange({ margin });
          }}
        />
        {isPaper ? (
          <>
            <li className="flex flex-col gap-2 px-4 py-2.5">
              <IosSegmentedControl
                label={messages.Orientation}
                value={settings.orientation}
                options={[
                  { value: "auto", label: messages.Auto },
                  { value: "portrait", label: messages.Portrait },
                  { value: "landscape", label: messages.Landscape },
                ]}
                onChange={function changeOrientation(orientation) {
                  onChange({ orientation });
                }}
              />
            </li>
            <li className="flex flex-col gap-2 px-4 pb-2.5">
              <IosSegmentedControl
                label={messages["Image placement"]}
                value={settings.fit}
                options={[
                  { value: "fit", label: messages.Fit },
                  { value: "fill", label: messages.Fill },
                ]}
                onChange={function changeFit(fit) {
                  onChange({ fit });
                }}
              />
            </li>
          </>
        ) : null}
      </IosListSection>
      <IosListSection
        className="px-0"
        footer={
          settings.compress
            ? undefined
            : messages["Without compression, JPEG and PNG images are embedded exactly as they are."]
        }
      >
        <IosSwitchRow
          label={messages["Compress images"]}
          checked={settings.compress}
          onCheckedChange={function changeCompress(compress) {
            onChange({ compress });
          }}
        />
        {settings.compress ? (
          <ToolSliderRow
            label={messages.Quality}
            min={30}
            max={95}
            value={settings.quality}
            formatValue={formatPercent}
            onChange={function changeQuality(quality) {
              onChange({ quality });
            }}
          />
        ) : null}
        <ToolTextInputRow
          label={messages["File name"]}
          value={settings.fileName}
          onChange={function changeFileName(fileName) {
            onChange({ fileName });
          }}
        />
      </IosListSection>
    </>
  );
}
