"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useEffectEvent, useRef, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { QrScannerMessageKey } from "./qr-scanner-messages";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { detectCodes, type DetectedCode } from "./decode-codes";

interface CameraScannerProps {
  readonly messages: ToolMessages<QrScannerMessageKey>;
  readonly onCodes: (codes: readonly DetectedCode[]) => void;
  readonly onError: (message: string) => void;
}

const scanIntervalMilliseconds = 250;

interface TorchCapabilities extends MediaTrackCapabilities {
  readonly torch?: boolean;
}

export function CameraScanner({
  messages,
  onCodes,
  onError,
}: CameraScannerProps): React.JSX.Element {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [track, setTrack] = useState<MediaStreamTrack | null>(null);
  const [isTorchOn, setIsTorchOn] = useState(false);
  const reportCodes = useEffectEvent(onCodes);
  const reportError = useEffectEvent(onError);
  const supportsTorch = Boolean(
    track && (track.getCapabilities() as TorchCapabilities | undefined)?.torch,
  );

  async function toggleTorch() {
    if (!track) return;
    const next = !isTorchOn;
    try {
      await track.applyConstraints({ advanced: [{ torch: next }] });
      setIsTorchOn(next);
    } catch {
      setIsTorchOn(false);
    }
  }

  useEffect(
    function runCamera() {
      const session = { isCancelled: false };
      function isStopped() {
        return session.isCancelled;
      }
      let stream: MediaStream | undefined;
      let timeoutId = 0;

      async function scanFrame() {
        const video = videoRef.current;
        if (isStopped() || !video) return;
        if (document.visibilityState === "visible" && video.readyState >= 2) {
          const codes = await detectCodes(video).catch(function ignoreFrame() {
            return [];
          });
          if (!isStopped() && codes.length > 0) reportCodes(codes);
        }
        if (!isStopped()) {
          timeoutId = window.setTimeout(function scanNextFrame() {
            void scanFrame();
          }, scanIntervalMilliseconds);
        }
      }

      async function startCamera() {
        if (!(navigator.mediaDevices as MediaDevices | undefined)?.getUserMedia) {
          reportError(messages["No camera is available."]);
          return;
        }
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: "environment" } },
            audio: false,
          });
        } catch (error) {
          reportError(
            error instanceof DOMException && error.name === "NotAllowedError"
              ? messages["Camera access was denied."]
              : messages["No camera is available."],
          );
          return;
        }
        if (isStopped()) {
          for (const mediaTrack of stream.getTracks()) mediaTrack.stop();
          return;
        }
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play().catch(function ignoreAutoplay() {});
        setTrack(stream.getVideoTracks()[0] ?? null);
        void scanFrame();
      }

      void startCamera();
      return function stopCamera() {
        session.isCancelled = true;
        window.clearTimeout(timeoutId);
        for (const mediaTrack of stream?.getTracks() ?? []) mediaTrack.stop();
        setTrack(null);
        setIsTorchOn(false);
      };
    },
    [messages],
  );

  return (
    <div className="flex flex-col gap-3">
      <div className="relative overflow-hidden rounded-ios-xl bg-black">
        <video
          ref={videoRef}
          aria-label={messages["Camera view"]}
          className="aspect-4/3 w-full object-cover"
          muted
          playsInline
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-[18%] rounded-ios-2xl border-2 border-white/80"
        />
      </div>
      <div className="flex items-center justify-between gap-3 px-1">
        <Text className="text-ios-footnote text-ios-secondary-label">
          {messages["Point the camera at a QR code or barcode."]}
        </Text>
        {supportsTorch ? (
          <button
            type="button"
            aria-pressed={isTorchOn}
            className={cn(iosChipButtonClassName, "shrink-0")}
            onClick={function startTorchToggle() {
              void toggleTorch();
            }}
          >
            {isTorchOn ? messages["Turn Flashlight Off"] : messages["Turn Flashlight On"]}
          </button>
        ) : null}
      </div>
    </div>
  );
}

declare global {
  interface MediaTrackConstraintSet {
    readonly torch?: ConstrainBoolean;
  }
}
