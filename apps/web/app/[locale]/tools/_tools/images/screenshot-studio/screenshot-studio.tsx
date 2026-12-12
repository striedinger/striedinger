"use client";
import type * as React from "react";

import { PhotoIcon } from "@workspace/icons/photo-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useEffectEvent, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { ScreenshotStudioMessageKey } from "./screenshot-studio-messages";
import type { Annotation, AnnotationTool, StudioBackground, StudioScene } from "./studio-scene";

import {
  iosChipButtonClassName,
  iosFilledButtonClassName,
} from "../../../../../../components/ios/ios-button-styles";
import { IosFileDropZone } from "../../../../../../components/ios/ios-file-drop-zone";
import { IosFloatingActionBar } from "../../../../../../components/ios/ios-floating-action-bar";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { ToolColorRow } from "../../../../../../components/tools/tool-color-row";
import { ToolFileButton } from "../../../../../../components/tools/tool-file-button";
import { ToolFilePicker } from "../../../../../../components/tools/tool-file-picker";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { downloadBlob } from "../../../../../../lib/download-blob";
import { getBaseName } from "../../../../../../lib/tools/file-names";
import { canvasToBlob } from "../../../../../../lib/tools/images";
import { getCanvasLimitScale, getCanvasLimits } from "../batch-shared/canvas-limits";
import { CollectionNoticeText } from "../batch-shared/collection-notice-text";
import { isEditableTarget } from "../batch-shared/is-editable-target";
import { useImageCollection } from "../batch-shared/use-image-collection";
import { readClipboardImage } from "./read-clipboard-image";
import { renderStudio } from "./render-studio";
import {
  StudioBackgroundSection,
  type BackgroundStyle,
  type CustomGradient,
} from "./studio-background-section";
import { StudioCanvas } from "./studio-canvas";
import { computeStudioLayout } from "./studio-layout";
import { gradientPresets } from "./studio-scene";
import { StudioSettingsSection } from "./studio-settings-section";

type ToolChoice = AnnotationTool | "none";

const toolLabelKeys = {
  none: "Off",
  arrow: "Arrow",
  rectangle: "Box",
  text: "Text",
} as const satisfies Record<ToolChoice, ScreenshotStudioMessageKey>;

type CopyState = "idle" | "copied" | "failed";

function resolveBackground(
  style: BackgroundStyle,
  presetIndex: number,
  solidColor: string,
  customGradient: CustomGradient,
): StudioBackground {
  switch (style) {
    case "preset": {
      const preset = gradientPresets[presetIndex] ?? gradientPresets[0];
      return { angle: preset.angle, colors: preset.colors, kind: "gradient" };
    }
    case "solid":
      return { color: solidColor, kind: "solid" };
    case "custom":
      return { ...customGradient, kind: "gradient" };
    case "transparent":
      return { kind: "transparent" };
    default:
      throw new RangeError("Unexpected style");
  }
}

interface ScreenshotStudioProps {
  readonly messages: ToolMessages<ScreenshotStudioMessageKey>;
}

export function ScreenshotStudio({ messages }: ScreenshotStudioProps): React.JSX.Element {
  const collection = useImageCollection({ bitmapMaxSide: 4096, maxFiles: 1 });
  const [settings, setSettings] = useState<Omit<StudioScene, "annotations" | "background">>({
    aspect: "auto",
    cornerRadius: 12,
    frame: "browser",
    frameTheme: "light",
    padding: 64,
    phoneCutout: "island",
    scale: 0.85,
    shadow: 50,
    title: "example.com",
  });
  const [backgroundStyle, setBackgroundStyle] = useState<BackgroundStyle>("preset");
  const [presetIndex, setPresetIndex] = useState(0);
  const [solidColor, setSolidColor] = useState("#f2f2f7");
  const [customGradient, setCustomGradient] = useState<CustomGradient>({
    angle: 135,
    colors: ["#0a84ff", "#30d158"],
  });
  const [annotations, setAnnotations] = useState<Annotation[]>([]);
  const [tool, setTool] = useState<ToolChoice>("none");
  const [annotationColor, setAnnotationColor] = useState("#ff3b30");
  const [annotationText, setAnnotationText] = useState("");
  const [exportScale, setExportScale] = useState<"1" | "2">("2");
  const [copyState, setCopyState] = useState<CopyState>("idle");
  const [isExporting, setIsExporting] = useState(false);
  const [pasteFailed, setPasteFailed] = useState(false);
  const [image] = collection.images;
  const scene: StudioScene = {
    ...settings,
    annotations,
    background: resolveBackground(backgroundStyle, presetIndex, solidColor, customGradient),
  };
  const layout = image ? computeStudioLayout(image, scene) : null;
  const desiredScale = layout ? layout.outputScale * Number(exportScale) : 1;
  const limitScale = layout
    ? getCanvasLimitScale(
        layout.width * desiredScale,
        layout.height * desiredScale,
        getCanvasLimits(),
      )
    : 1;
  const finalScale = desiredScale * limitScale;
  const outputSize = layout
    ? `${Math.round(layout.width * finalScale)} × ${Math.round(layout.height * finalScale)} px`
    : "";

  function loadScreenshot(files: readonly File[]) {
    setAnnotations([]);
    setPasteFailed(false);
    void collection.add(files.slice(0, 1), true);
  }

  async function pasteFromClipboard() {
    const file = await readClipboardImage();
    if (file) loadScreenshot([file]);
    else setPasteFailed(true);
  }

  const handlePaste = useEffectEvent(function handlePaste<EventType extends ClipboardEvent>(
    event: Readonly<EventType>,
  ) {
    if (isEditableTarget(event.target)) return;
    const files = Array.from(event.clipboardData?.files ?? []).filter(function isImage(file) {
      return file.type.startsWith("image/");
    });
    if (files.length === 0) return;
    event.preventDefault();
    loadScreenshot(files);
  });

  useEffect(function listenForPaste() {
    window.addEventListener("paste", handlePaste);
    return function stopListening() {
      window.removeEventListener("paste", handlePaste);
    };
  }, []);

  useEffect(
    function resetCopyConfirmation(): (() => void) | undefined {
      if (copyState === "idle") return undefined;
      const timeoutId = window.setTimeout(function reset() {
        setCopyState("idle");
      }, 2000);
      return function cancelReset() {
        window.clearTimeout(timeoutId);
      };
    },
    [copyState],
  );

  function renderExport() {
    if (!image?.bitmap || !layout) return Promise.reject(new Error("No screenshot"));
    return canvasToBlob(renderStudio(image.bitmap, layout, scene, finalScale), "image/png");
  }

  async function downloadPng() {
    if (!image) return;
    setIsExporting(true);
    try {
      downloadBlob(await renderExport(), `${getBaseName(image.file.name)}-framed.png`);
    } finally {
      setIsExporting(false);
    }
  }

  async function copyImage() {
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": renderExport() })]);
      setCopyState("copied");
    } catch {
      setCopyState("failed");
    }
  }

  if (!image || !layout) {
    return (
      <>
        <ToolFilePicker
          accept="image/*"
          icon={<PhotoIcon />}
          labels={{
            choose: messages["Choose Screenshot"],
            description:
              messages[
                "Put a screenshot in a browser, window, phone, or laptop frame on a background. You can also paste one."
              ],
            drop: messages["Drop files to add them"],
            note: messages["Your files stay on this device."],
            title: collection.isLoading ? messages["Processing…"] : messages["Add a screenshot"],
          }}
          onFiles={loadScreenshot}
        />
        <div className="flex justify-center">
          <button
            type="button"
            className={iosChipButtonClassName}
            onClick={function paste() {
              void pasteFromClipboard();
            }}
          >
            {messages.Paste}
          </button>
        </div>
        {pasteFailed ? (
          <Text role="alert" className="px-5 text-center text-ios-footnote text-ios-red">
            {
              messages[
                "There is no image on the clipboard, or the browser did not allow reading it."
              ]
            }
          </Text>
        ) : null}
        <CollectionNoticeText
          labels={{
            rejected: messages["Files that could not be read: {count}"],
            skipped: messages["Files over the limit of {max} that were skipped: {count}"],
          }}
          maxFiles={1}
          notice={collection.notice}
        />
      </>
    );
  }

  return (
    <div className="flex flex-col gap-6 pb-24">
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <Text
            aria-live="polite"
            className="px-4 text-ios-footnote text-ios-secondary-label tabular-nums"
          >
            {outputSize}
          </Text>
          <div className="flex gap-2">
            <button
              type="button"
              className={iosChipButtonClassName}
              onClick={function paste() {
                void pasteFromClipboard();
              }}
            >
              {messages.Paste}
            </button>
            <ToolFileButton
              accept="image/*"
              label={messages["Choose Another"]}
              onFiles={loadScreenshot}
            />
          </div>
        </div>
        {image.bitmap ? (
          <StudioCanvas
            screenshot={image.bitmap}
            layout={layout}
            scene={scene}
            tool={tool}
            annotationColor={annotationColor}
            annotationText={annotationText}
            label={messages.Preview}
            onAnnotate={function addAnnotation(annotation) {
              setAnnotations(function append(current: readonly Annotation[]) {
                return [...current, annotation];
              });
            }}
          />
        ) : null}
        {limitScale < 1 ? (
          <Text
            aria-live="polite"
            aria-atomic="true"
            className="px-5 text-ios-footnote text-ios-orange"
          >
            {formatMessage(
              messages[
                "The export is scaled to {percent}% to stay within this browser's canvas limits."
              ],
              { percent: Math.floor(limitScale * 100) },
            )}
          </Text>
        ) : null}
        {pasteFailed ? (
          <Text role="alert" className="px-5 text-ios-footnote text-ios-red">
            {
              messages[
                "There is no image on the clipboard, or the browser did not allow reading it."
              ]
            }
          </Text>
        ) : null}
      </div>
      <IosFileDropZone label={messages["Drop files to add them"]} onFiles={loadScreenshot} />
      <StudioSettingsSection
        messages={messages}
        scene={scene}
        onChange={function updateSettings(patch) {
          setSettings(function merge(current) {
            return { ...current, ...patch };
          });
        }}
      />
      <StudioBackgroundSection
        messages={messages}
        style={backgroundStyle}
        presetIndex={presetIndex}
        solidColor={solidColor}
        customGradient={customGradient}
        onStyleChange={setBackgroundStyle}
        onPresetChange={setPresetIndex}
        onSolidColorChange={setSolidColor}
        onCustomGradientChange={setCustomGradient}
      />
      <div className="flex flex-col gap-2">
        <IosSegmentedControl
          label={messages.Annotate}
          value={tool}
          options={(["none", "arrow", "rectangle", "text"] as const).map(
            function createOption(value) {
              return { value, label: messages[toolLabelKeys[value]] };
            },
          )}
          onChange={setTool}
        />
        <IosListSection
          className="px-0"
          label={messages.Annotate}
          footer={
            tool === "text"
              ? messages["Type the text, then tap the screenshot where it goes."]
              : tool === "none"
                ? messages["Pick a tool, then drag over the screenshot to mark it up."]
                : messages["Drag over the screenshot to draw."]
          }
        >
          <ToolColorRow
            label={messages.Color}
            value={annotationColor}
            onChange={setAnnotationColor}
          />
          {tool === "text" ? (
            <ToolTextInputRow
              label={messages.Text}
              value={annotationText}
              placeholder={messages["Your note"]}
              onChange={setAnnotationText}
            />
          ) : null}
        </IosListSection>
        {annotations.length > 0 ? (
          <div className="flex gap-2 px-1">
            <button
              type="button"
              className={iosChipButtonClassName}
              onClick={function undo() {
                setAnnotations(annotations.slice(0, -1));
              }}
            >
              {messages.Undo}
            </button>
            <button
              type="button"
              className={iosChipButtonClassName}
              onClick={function clearAnnotations() {
                setAnnotations([]);
              }}
            >
              {messages["Clear Marks"]}
            </button>
          </div>
        ) : null}
      </div>
      <IosSegmentedControl
        label={messages["Export size"]}
        value={exportScale}
        options={[
          { value: "1", label: "1×" },
          { value: "2", label: "2×" },
        ]}
        onChange={setExportScale}
      />
      <IosFloatingActionBar className="gap-2">
        <button
          type="button"
          aria-live="polite"
          className={cn(
            iosFilledButtonClassName,
            "pointer-events-auto flex-1 bg-ios-fill text-ios-tint shadow-none sm:max-w-48",
          )}
          onClick={function startCopy() {
            void copyImage();
          }}
        >
          {copyState === "copied"
            ? messages.Copied
            : copyState === "failed"
              ? messages["Copy failed"]
              : messages["Copy Image"]}
        </button>
        <button
          type="button"
          disabled={isExporting}
          className={cn(iosFilledButtonClassName, "pointer-events-auto flex-1 sm:max-w-48")}
          onClick={function startDownload() {
            void downloadPng();
          }}
        >
          {isExporting ? messages["Processing…"] : messages["Download PNG"]}
        </button>
      </IosFloatingActionBar>
    </div>
  );
}
