"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { useState } from "react";

import type { PdfImageAsset } from "../documents-shared/read-image-for-pdf";
import type { PagePoint } from "./editor-objects";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { ToolColorRow } from "../../../../../../components/tools/tool-color-row";
import { ToolFileButton } from "../../../../../../components/tools/tool-file-button";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { readImageForPdf } from "../documents-shared/read-image-for-pdf";
import { signatureFontFamily, strokesToImage, typedSignatureToImage } from "./signature-image";
import { SignaturePad } from "./signature-pad";

type SignatureMode = "draw" | "type" | "upload";

interface SignatureLabels {
  readonly add: string;
  readonly clear: string;
  readonly color: string;
  readonly draw: string;
  readonly failed: string;
  readonly heading: string;
  readonly name: string;
  readonly note: string;
  readonly pad: string;
  readonly type: string;
  readonly upload: string;
  readonly uploadButton: string;
  readonly uploadHint: string;
}

interface SignatureSectionProps {
  readonly labels: SignatureLabels;
  readonly onAdd: (asset: PdfImageAsset) => void;
}

export function SignatureSection({ labels, onAdd }: SignatureSectionProps): React.JSX.Element {
  const [mode, setMode] = useState<SignatureMode>("draw");
  const [strokes, setStrokes] = useState<readonly (readonly PagePoint[])[]>([]);
  const [name, setName] = useState("");
  const [color, setColor] = useState("#1c2a5a");
  const [error, setError] = useState("");

  async function add() {
    setError("");
    try {
      if (mode === "draw" && strokes.length > 0) {
        onAdd(await strokesToImage(strokes, 3, color));
        setStrokes([]);
      } else if (mode === "type" && name.trim()) {
        onAdd(await typedSignatureToImage(name.trim(), color));
      }
    } catch {
      setError(labels.failed);
    }
  }

  async function upload(files: readonly File[]) {
    const [file] = files;
    if (!file) return;
    setError("");
    try {
      onAdd(await readImageForPdf(file));
    } catch {
      setError(labels.failed);
    }
  }

  return (
    <section className="flex flex-col gap-3" aria-label={labels.heading}>
      <IosSegmentedControl
        className="mx-4"
        label={labels.heading}
        value={mode}
        options={[
          { label: labels.draw, value: "draw" },
          { label: labels.type, value: "type" },
          { label: labels.upload, value: "upload" },
        ]}
        onChange={setMode}
      />
      {mode === "upload" ? (
        <div className="flex flex-col items-start gap-2 px-4">
          <Text className="text-ios-footnote text-ios-secondary-label">{labels.uploadHint}</Text>
          <ToolFileButton
            accept="image/png,image/jpeg,image/webp"
            label={labels.uploadButton}
            onFiles={function uploadSignature(files) {
              void upload(files);
            }}
          />
        </div>
      ) : (
        <>
          <IosListSection className="px-0">
            {mode === "type" ? (
              <ToolTextInputRow label={labels.name} value={name} onChange={setName} />
            ) : null}
            <ToolColorRow label={labels.color} value={color} onChange={setColor} />
          </IosListSection>
          {mode === "draw" ? (
            <SignaturePad
              color={color}
              label={labels.pad}
              lineWidth={3}
              strokes={strokes}
              onChange={setStrokes}
            />
          ) : (
            <Text
              aria-hidden="true"
              numberOfLines={1}
              className="mx-4 min-h-20 rounded-ios-lg bg-white px-5 py-3 text-5xl shadow-ios-raised"
              style={{ color, fontFamily: signatureFontFamily }}
            >
              {name}
            </Text>
          )}
          <div className="flex flex-wrap gap-2 px-4">
            <button
              type="button"
              className={iosChipButtonClassName}
              disabled={mode === "draw" ? strokes.length === 0 : !name.trim()}
              onClick={function addSignature() {
                void add();
              }}
            >
              {labels.add}
            </button>
            {mode === "draw" ? (
              <button
                type="button"
                className={iosChipButtonClassName}
                disabled={strokes.length === 0}
                onClick={function clearPad() {
                  setStrokes([]);
                }}
              >
                {labels.clear}
              </button>
            ) : null}
          </div>
        </>
      )}
      {error ? (
        <Text role="alert" className="px-5 text-ios-footnote text-ios-red">
          {error}
        </Text>
      ) : null}
      <Text className="px-5 text-ios-footnote text-ios-secondary-label">{labels.note}</Text>
    </section>
  );
}
