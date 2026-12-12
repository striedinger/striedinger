"use client";
import type * as React from "react";

import { useEffect, useRef, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { AudioInspectorMessageKey } from "./audio-inspector-messages";
import type { WaveformImageOptions, WaveformStyle } from "./waveform-image";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolColorRow } from "../../../../../../components/tools/tool-color-row";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { ToolPreviewSurface } from "../../../../../../components/tools/tool-preview-surface";
import { consumeResult } from "../../../../../../lib/consume-result";
import { downloadBlob } from "../../../../../../lib/download-blob";
import { canvasToBlob } from "../../../../../../lib/tools/images";
import { ListActionRow } from "../shared/list-action-row";
import { createWaveformSvg, drawWaveformImage } from "./waveform-image";

interface WaveformImageSectionProps {
  readonly fileStem: string;
  readonly levels: Readonly<Float32Array>;
  readonly messages: ToolMessages<AudioInspectorMessageKey>;
}

function clampSize(value: number, fallback: number) {
  return Number.isFinite(value) ? Math.min(8000, Math.max(16, Math.round(value))) : fallback;
}

export function WaveformImageSection({
  fileStem,
  levels,
  messages,
}: WaveformImageSectionProps): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [style, setStyle] = useState<WaveformStyle>("bars");
  const [width, setWidth] = useState(1200);
  const [height, setHeight] = useState(240);
  const [barWidth, setBarWidth] = useState(6);
  const [barGap, setBarGap] = useState(3);
  const [color, setColor] = useState("#007aff");
  const [background, setBackground] = useState("#ffffff");
  const [isTransparent, setIsTransparent] = useState(true);
  const options: WaveformImageOptions = {
    background: isTransparent ? null : background,
    barGap: Math.max(0, barGap),
    barWidth: Math.max(1, barWidth),
    color,
    height: clampSize(height, 240),
    style,
    width: clampSize(width, 1200),
  };

  useEffect(function drawPreview() {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    canvas.width = options.width;
    canvas.height = options.height;
    drawWaveformImage(context, levels, options);
  });

  return (
    <>
      <ToolPreviewSurface>
        <canvas
          ref={canvasRef}

          aria-label={messages["Waveform preview"]}
          className="h-auto max-h-60 w-full object-contain"
        >
          {messages["Waveform preview"]}
        </canvas>
      </ToolPreviewSurface>
      <IosSegmentedControl
        className="mx-4"
        label={messages.Style}
        value={style}
        options={[
          { label: messages.Bars, value: "bars" },
          { label: messages.Mirror, value: "mirror" },
          { label: messages.Line, value: "line" },
        ]}
        onChange={setStyle}
      />
      <IosListSection className="px-0">
        <ToolNumberRow
          label={messages.Width}
          min={16}
          max={8000}
          step={1}
          unit="px"
          value={width}
          onChange={setWidth}
        />
        <ToolNumberRow
          label={messages.Height}
          min={16}
          max={8000}
          step={1}
          unit="px"
          value={height}
          onChange={setHeight}
        />
        {style === "bars" ? (
          <>
            <ToolNumberRow
              label={messages["Bar Width"]}
              min={1}
              max={100}
              step={1}
              unit="px"
              value={barWidth}
              onChange={setBarWidth}
            />
            <ToolNumberRow
              label={messages["Bar Gap"]}
              min={0}
              max={100}
              step={1}
              unit="px"
              value={barGap}
              onChange={setBarGap}
            />
          </>
        ) : null}
        <ToolColorRow label={messages.Color} value={color} onChange={setColor} />
        <IosSwitchRow
          label={messages["Transparent Background"]}
          checked={isTransparent}
          onCheckedChange={setIsTransparent}
        />
        {isTransparent ? null : (
          <ToolColorRow label={messages.Background} value={background} onChange={setBackground} />
        )}
      </IosListSection>
      <IosListSection className="px-0">
        <ListActionRow
          label={messages["Download PNG"]}
          onClick={function savePng() {
            const canvas = canvasRef.current;
            if (!canvas) return;
            void consumeResult(canvasToBlob(canvas, "image/png"), function save(blob) {
              downloadBlob(blob, `${fileStem}-waveform.png`);
            });
          }}
        />
        <ListActionRow
          label={messages["Download SVG"]}
          onClick={function saveSvg() {
            downloadBlob(
              new Blob([createWaveformSvg(levels, options)], { type: "image/svg+xml" }),
              `${fileStem}-waveform.svg`,
            );
          }}
        />
      </IosListSection>
    </>
  );
}
