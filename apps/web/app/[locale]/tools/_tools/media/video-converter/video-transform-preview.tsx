"use client";
import type * as React from "react";
import type { RefObject } from "react";

import { useEffect, useRef } from "react";

import type { CropRectangle, Rotation } from "./video-geometry";

interface VideoTransformPreviewProps {
  readonly crop: CropRectangle | null;
  readonly flip: boolean;
  readonly label: string;
  readonly rotation: Rotation;
  readonly upright: { readonly height: number; readonly width: number };
  readonly videoRef: RefObject<HTMLVideoElement | null>;
}

const maximumPreviewWidth = 960;

export function VideoTransformPreview<Props extends VideoTransformPreviewProps>({
  crop,
  flip,
  label,
  rotation,
  upright,
  videoRef,
}: Readonly<Props>): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(
    function drawFrames(): (() => void) | undefined {
      const canvas = canvasRef.current;
      const context = canvas?.getContext("2d");
      if (!canvas || !context) return undefined;
      const scale = Math.min(1, maximumPreviewWidth / upright.width);
      canvas.width = Math.round(upright.width * scale);
      canvas.height = Math.round(upright.height * scale);
      let frame = 0;
      function draw() {
        const video = videoRef.current;
        if (canvas && context && video && video.readyState >= 2) {
          const isQuarterTurn = rotation === 90 || rotation === 270;
          const drawnWidth = isQuarterTurn ? canvas.height : canvas.width;
          const drawnHeight = isQuarterTurn ? canvas.width : canvas.height;
          context.save();
          context.clearRect(0, 0, canvas.width, canvas.height);
          context.translate(canvas.width / 2, canvas.height / 2);
          if (flip) context.scale(-1, 1);
          context.rotate((rotation * Math.PI) / 180);
          context.drawImage(video, -drawnWidth / 2, -drawnHeight / 2, drawnWidth, drawnHeight);
          context.restore();
          if (crop) {
            context.fillStyle = "rgb(0 0 0 / 0.55)";
            context.beginPath();
            context.rect(0, 0, canvas.width, canvas.height);
            context.rect(
              crop.left * scale,
              crop.top * scale,
              crop.width * scale,
              crop.height * scale,
            );
            context.fill("evenodd");
            context.strokeStyle = "rgb(255 214 10)";
            context.lineWidth = 2;
            context.strokeRect(
              crop.left * scale,
              crop.top * scale,
              crop.width * scale,
              crop.height * scale,
            );
          }
        }
        frame = requestAnimationFrame(draw);
      }
      frame = requestAnimationFrame(draw);
      return function stopDrawing() {
        cancelAnimationFrame(frame);
      };
    },
    [crop, flip, rotation, upright.height, upright.width, videoRef],
  );

  return (
    <canvas
      ref={canvasRef}

      aria-label={label}
      className="mx-auto max-h-[60vh] max-w-full rounded-ios-xl bg-black shadow-ios-raised"
    >
      {label}
    </canvas>
  );
}
