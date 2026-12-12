"use client";
import type * as React from "react";

import { CameraIcon } from "@workspace/icons/camera-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useEffectEvent, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { QrScannerMessageKey } from "./qr-scanner-messages";

import {
  iosChipButtonClassName,
  iosFilledButtonClassName,
} from "../../../../../../components/ios/ios-button-styles";
import { IosFileDropZone } from "../../../../../../components/ios/ios-file-drop-zone";
import { ToolFileButton } from "../../../../../../components/tools/tool-file-button";
import { consumeResult } from "../../../../../../lib/consume-result";
import { hasText } from "../../../../../../lib/values";
import { CameraScanner } from "./camera-scanner";
import { classifyScan } from "./classify-scan";
import { decodeImageFile, type DetectedCode } from "./decode-codes";
import { ScanResultCard, type ScanResult } from "./scan-result-card";

interface QrScannerProps {
  readonly messages: ToolMessages<QrScannerMessageKey>;
}

const maximumResults = 50;

export function QrScanner({ messages }: QrScannerProps): React.JSX.Element {
  const [isCameraOn, setIsCameraOn] = useState(false);
  const [results, setResults] = useState<readonly ScanResult[]>([]);
  const [notice, setNotice] = useState<string | null>(null);

  function addCodes(codes: readonly DetectedCode[]) {
    setResults(function mergeResults<Item extends ScanResult>(current: readonly Readonly<Item>[]) {
      const added = codes.map(function toResult(code) {
        return {
          ...code,
          id: `${code.format}:${code.rawValue}`,
          content: classifyScan(code.rawValue),
        };
      });
      const addedIds = new Set(
        added.map(function mapSelectId(entryValue: { readonly id: string }) {
          return selectId(entryValue);
        }),
      );
      return [
        ...added,
        ...current.filter(function isNotRepeated<ResultType extends ScanResult>(
          result: Readonly<ResultType>,
        ) {
          return !addedIds.has(result.id);
        }),
      ].slice(0, maximumResults);
    });
  }

  function scanImage(file: File) {
    setNotice(null);
    void consumeResult(
      decodeImageFile(file),
      function showCodes<Item extends DetectedCode>(codes: readonly Readonly<Item>[]) {
        if (codes.length === 0) setNotice(messages["No code was found in this image."]);
        else addCodes(codes);
      },
      function showUnreadable() {
        setNotice(messages["This file could not be read."]);
      },
    );
  }

  const scanPastedImage = useEffectEvent(scanImage);

  useEffect(function scanPastedImages() {
    function handlePaste<EventType extends ClipboardEvent>(event: Readonly<EventType>) {
      const image = Array.from(event.clipboardData?.files ?? []).find(function isImage(file) {
        return file.type.startsWith("image/");
      });
      if (image) {
        event.preventDefault();
        scanPastedImage(image);
      }
    }
    window.addEventListener("paste", handlePaste);
    return function stopScanningPastes() {
      window.removeEventListener("paste", handlePaste);
    };
  }, []);

  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          className={cn(iosFilledButtonClassName, isCameraOn && "bg-ios-red")}
          onClick={function toggleCamera() {
            setNotice(null);
            setIsCameraOn(!isCameraOn);
          }}
        >
          <CameraIcon aria-hidden="true" />
          {isCameraOn ? messages["Stop Camera"] : messages["Scan with Camera"]}
        </button>
        <ToolFileButton
          accept="image/*"
          label={messages["Choose Image"]}
          className="h-12.5 justify-center text-ios-body"
          onFiles={function scanChosenImage([file]) {
            if (file) scanImage(file);
          }}
        />
      </div>
      <Text className="px-5 text-ios-footnote text-ios-secondary-label">
        {messages["Paste or drop a screenshot, or choose an image. Images stay on this device."]}
      </Text>
      {isCameraOn ? (
        <CameraScanner
          messages={messages}
          onCodes={addCodes}
          onError={function stopWithError(message) {
            setIsCameraOn(false);
            setNotice(message);
          }}
        />
      ) : null}
      <div aria-live="polite" className="flex flex-col gap-4">
        {hasText(notice) ? (
          <Text role="alert" className="px-5 text-ios-subheadline text-ios-red">
            {notice}
          </Text>
        ) : null}
        {results.length > 0 ? (
          <>
            <div className="flex items-center justify-between px-5">
              <Text as="h2" className="text-ios-subheadline font-semibold text-ios-secondary-label">
                {messages.Results}
              </Text>
              <button
                type="button"
                className={iosChipButtonClassName}
                onClick={function clearResults() {
                  setResults([]);
                }}
              >
                {messages.Clear}
              </button>
            </div>
            {results.map(function renderResult<ResultType extends ScanResult>(
              result: Readonly<ResultType>,
            ) {
              return <ScanResultCard key={result.id} result={result} messages={messages} />;
            })}
          </>
        ) : null}
      </div>
      <IosFileDropZone
        label={messages["Drop an image to scan it"]}
        onFiles={function scanDroppedImage([file]) {
          if (file) scanImage(file);
        }}
      />
    </>
  );
}

function selectId(result: { readonly id: string }) {
  return result.id;
}
