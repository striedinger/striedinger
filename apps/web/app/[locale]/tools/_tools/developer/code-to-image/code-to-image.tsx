"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useRef, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { CodeImageSettings } from "./code-image-settings";
import type { CodeToImageMessageKey } from "./code-to-image-messages";
import type { CodeToken } from "./code-tokens";
import type * as HighlightCodeModule from "./highlight-code";
import type { CodeLanguage } from "./highlight-code";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { ToolPreviewSurface } from "../../../../../../components/tools/tool-preview-surface";
import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";
import { consumeResult } from "../../../../../../lib/consume-result";
import { downloadBlob } from "../../../../../../lib/download-blob";
import { useDebouncedValue } from "../../../../../../lib/tools/use-debounced-value";
import { CodeImageOptions } from "./code-image-options";
import {
  defaultCodeImageSettings,
  maximumImageWidth,
  minimumImageWidth,
} from "./code-image-settings";
import { codeThemes } from "./code-themes";
import { expandTabs, tokenizePlainText } from "./code-tokens";
import {
  codeFontFamily,
  createCodeImageSvg,
  drawCodeImage,
  layoutCodeImage,
} from "./render-code-image";

interface CodeToImageProps {
  readonly messages: ToolMessages<CodeToImageMessageKey>;
}

interface HighlightedCode {
  readonly code: string;
  readonly language: CodeLanguage | "";
  readonly lines: readonly CodeToken[][];
  readonly requestedLanguage: CodeLanguage | "auto";
}

type CopyState = "idle" | "copied" | "failed";

const maximumCodeLength = 20_000;
const exportScale = 2;

const sampleCode = `function greet(name: string) {
  const message = \`Hello, \${name}!\`;
  console.log(message);
  return message.length;
}

greet("world");`;

function clampWidth(width: number) {
  return Number.isFinite(width)
    ? Math.min(Math.max(width, minimumImageWidth), maximumImageWidth)
    : minimumImageWidth;
}

function createLayout(lines: readonly Readonly<CodeToken[]>[], settings: CodeImageSettings) {
  const context = document.createElement("canvas").getContext("2d");
  const font = `${settings.fontSize}px ${codeFontFamily}`;
  if (context) context.font = font;
  function measure(text: string) {
    return context ? context.measureText(text).width : text.length * settings.fontSize * 0.6;
  }
  return layoutCodeImage(
    lines,
    {
      backgroundMode: settings.backgroundMode,
      backgroundPreset: settings.backgroundPreset,
      chrome: settings.showsWindowControls ? "mac" : "none",
      fixedWidth: settings.isFixedWidth ? clampWidth(settings.fixedWidth) : undefined,
      fontSize: settings.fontSize,
      lineNumbers: settings.lineNumbers,
      padding: settings.padding,
      solidColor: settings.solidColor,
      theme: codeThemes[settings.themeId],
      title: settings.title,
    },
    measure,
  );
}

function canvasToPng<CanvasType extends HTMLCanvasElement>(canvas: Readonly<CanvasType>) {
  return new Promise<Blob>(function waitForBlob(resolve, reject) {
    canvas.toBlob(function receiveBlob(blob) {
      if (blob) resolve(blob);
      else reject(new Error("The image could not be encoded."));
    }, "image/png");
  });
}

export function CodeToImage({ messages }: CodeToImageProps): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [code, setCode] = useState(sampleCode);
  const [settings, setSettings] = useState<CodeImageSettings>(defaultCodeImageSettings);
  const [highlighted, setHighlighted] = useState<HighlightedCode | undefined>();
  const [copyState, setCopyState] = useState<CopyState>("idle");
  const debouncedCode = useDebouncedValue(expandTabs(code, 4), 200);
  const isCurrent =
    highlighted?.code === debouncedCode && highlighted.requestedLanguage === settings.language;
  const lines = isCurrent ? highlighted.lines : tokenizePlainText(debouncedCode);

  useEffect(
    function highlight() {
      let isLatest = true;
      const requestedLanguage = settings.language;
      void consumeResult(
        import("./highlight-code").then(function runHighlighter<
          InputProps extends typeof HighlightCodeModule,
        >({ highlightCode }: Readonly<InputProps>) {
          return highlightCode(debouncedCode, requestedLanguage);
        }),
        function storeHighlight<Result extends Pick<HighlightedCode, "language" | "lines">>(
          result: Readonly<Result>,
        ) {
          if (isLatest) setHighlighted({ ...result, code: debouncedCode, requestedLanguage });
        },
      );
      return function ignoreStale() {
        isLatest = false;
      };
    },
    [debouncedCode, settings.language],
  );

  useEffect(
    function drawPreview() {
      const canvas = canvasRef.current;
      if (!canvas) return;
      drawCodeImage(canvas, createLayout(lines, settings), exportScale);
    },
    [lines, settings],
  );

  useEffect(
    function resetCopyState(): (() => void) | undefined {
      if (copyState === "idle") return undefined;
      const timeoutId = window.setTimeout(function clearCopyState() {
        setCopyState("idle");
      }, 2_000);
      return function cancelReset() {
        window.clearTimeout(timeoutId);
      };
    },
    [copyState],
  );

  function renderPng() {
    const canvas = document.createElement("canvas");
    drawCodeImage(canvas, createLayout(lines, settings), exportScale);
    return canvasToPng(canvas);
  }

  async function downloadPng() {
    downloadBlob(await renderPng(), "code.png");
  }

  async function copyImage() {
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": renderPng() })]);
      setCopyState("copied");
    } catch {
      setCopyState("failed");
    }
  }

  return (
    <>
      <div className="grid gap-6 lg:grid-cols-2 lg:gap-5">
        <ToolTextPane
          heading={messages.Code}
          value={code}
          placeholder={messages["Paste or type code"]}
          maxLength={maximumCodeLength}
          monospace
          size="lg"
          onChange={setCode}
        />
        <div className="flex min-w-0 flex-col gap-1.5">
          <Text as="h2" className="px-5 text-ios-footnote text-ios-secondary-label uppercase">
            {messages.Preview}
          </Text>
          <ToolPreviewSurface className="min-h-56 overflow-auto">
            <canvas
              ref={canvasRef}

              aria-label={messages["Image of the code"]}
              className="h-auto max-w-full"
            >
              {messages["Image of the code"]}
            </canvas>
          </ToolPreviewSurface>
          <div className="flex flex-wrap items-center gap-2 px-1">
            <button
              type="button"
              className={iosChipButtonClassName}
              onClick={function startDownload() {
                void downloadPng();
              }}
            >
              {messages["Download PNG"]}
            </button>
            <button
              type="button"
              className={iosChipButtonClassName}
              onClick={function downloadSvg() {
                const svg = createCodeImageSvg(createLayout(lines, settings));
                downloadBlob(new Blob([svg], { type: "image/svg+xml" }), "code.svg");
              }}
            >
              {messages["Download SVG"]}
            </button>
            <button
              type="button"
              className={iosChipButtonClassName}
              onClick={function startCopy() {
                void copyImage();
              }}
            >
              {copyState === "copied" ? messages.Copied : messages["Copy image"]}
            </button>
            <output
              className={cn("text-ios-footnote text-ios-red", copyState !== "failed" && "sr-only")}
            >
              {copyState === "failed" ? messages["Could not copy the image."] : ""}
            </output>
          </div>
        </div>
      </div>
      <CodeImageOptions
        settings={settings}
        detectedLanguage={isCurrent && settings.language === "auto" ? highlighted.language : ""}
        messages={messages}
        onChange={function updateSettings(change) {
          setSettings(function applyChange(current) {
            return { ...current, ...change };
          });
        }}
      />
      <Text className="px-5 text-ios-footnote text-ios-secondary-label">
        {
          messages[
            "The PNG is drawn at twice the size shown for sharp text. The code is only drawn, never run."
          ]
        }{" "}
        {messages["Everything runs on this device. Nothing is uploaded."]}
      </Text>
    </>
  );
}
