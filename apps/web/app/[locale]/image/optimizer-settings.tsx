"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";

import type { CompressionMode, ImageOptimizerLabels, OutputFormat } from "./types";

import { IosListSection } from "../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../components/ios/ios-segmented-control";

interface OptimizerSettingsProps {
  readonly autoSavingsTarget: number;
  readonly compressionMode: CompressionMode;
  readonly labels: ImageOptimizerLabels;
  readonly maxDimension: number;
  readonly onCompressionModeChange: (compressionMode: CompressionMode) => void;
  readonly onMaxDimensionChange: (maxDimension: number) => void;
  readonly onOutputFormatChange: (outputFormat: OutputFormat) => void;
  readonly onQualityChange: (quality: number) => void;
  readonly onQualitySettle: () => void;
  readonly outputFormat: OutputFormat;
  readonly quality: number;
}

const maxDimensionValues = ["1280", "1920", "2560", "3840"] as const;

export function OptimizerSettings({
  autoSavingsTarget,
  compressionMode,
  labels,
  maxDimension,
  onCompressionModeChange,
  onMaxDimensionChange,
  onOutputFormatChange,
  onQualityChange,
  onQualitySettle,
  outputFormat,
  quality,
}: OptimizerSettingsProps): React.JSX.Element {
  const isLossless = compressionMode === "lossless";
  const formatOptions: { readonly label: string; readonly value: OutputFormat }[] = [
    { label: labels.autoFormat, value: "auto" },
    { label: labels.avif, value: "image/avif" },
    { label: labels.webp, value: "image/webp" },
    ...(isLossless ? [] : [{ label: labels.jpeg, value: "image/jpeg" as const }]),
    { label: labels.png, value: "image/png" },
  ];

  return (
    <>
      <IosListSection className="px-0" header={labels.compressionMode}>
        <li className="px-4 py-3">
          <IosSegmentedControl
            label={labels.compressionMode}
            value={compressionMode}
            onChange={onCompressionModeChange}
            options={[
              { label: labels.balancedMode, value: "balanced" },
              { label: labels.smallestMode, value: "smallest" },
              { label: labels.losslessMode, value: "lossless" },
            ]}
          />
        </li>
      </IosListSection>
      {isLossless ? null : (
        <IosListSection className="px-0" header={labels.quality} footer={labels.qualityHint}>
          <li className="flex min-h-13 items-center gap-3 px-4">
            <input
              type="range"
              min="35"
              max="95"
              value={quality}
              aria-label={labels.quality}
              aria-valuetext={`${quality}%`}
              onChange={function changeQuality(event: {
                readonly target: { readonly value: string };
              }) {
                onQualityChange(Number(event.target.value));
              }}
              onPointerUp={onQualitySettle}
              onKeyUp={onQualitySettle}
              className="h-7 min-w-0 flex-1 cursor-pointer accent-ios-tint"
            />
            <Text
              as="span"
              aria-hidden="true"
              className="w-11 text-right text-ios-body text-ios-secondary-label tabular-nums"
            >
              {quality}%
            </Text>
          </li>
        </IosListSection>
      )}
      <IosListSection className="px-0" header={labels.maxDimension} footer={labels.dimensionHint}>
        <li className="px-4 py-3">
          <IosSegmentedControl
            label={labels.maxDimension}
            value={String(maxDimension)}
            disabled={isLossless}
            onChange={function changeMaxDimension(value) {
              onMaxDimensionChange(Number(value));
            }}
            options={[
              { label: labels.originalDimensions, value: "0" },
              ...maxDimensionValues.map(function createOption(value) {
                return { label: value, value };
              }),
            ]}
          />
        </li>
      </IosListSection>
      <IosListSection
        className="px-0"
        header={labels.format}
        footer={
          outputFormat === "auto" && !isLossless
            ? `${labels.autoTarget}: ~${autoSavingsTarget}% ${labels.saved}`
            : undefined
        }
      >
        <li className="px-4 py-3">
          <IosSegmentedControl
            label={labels.format}
            value={outputFormat}
            onChange={onOutputFormatChange}
            options={formatOptions}
          />
        </li>
      </IosListSection>
    </>
  );
}
