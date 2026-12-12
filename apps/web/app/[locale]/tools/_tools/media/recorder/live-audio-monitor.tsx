"use client";
import type * as React from "react";

import { useEffect, useRef } from "react";

interface LiveAudioMonitorProps {
  readonly labels: { readonly level: string; readonly waveform: string };
  readonly stream: MediaStream;
}

export function LiveAudioMonitor<Props extends LiveAudioMonitorProps>({
  labels,
  stream,
}: Readonly<Props>): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const meterRef = useRef<HTMLDivElement>(null);

  useEffect(
    function monitorStream(): (() => void) | undefined {
      const canvas = canvasRef.current;
      const meter = meterRef.current;
      const context = canvas?.getContext("2d");
      if (!canvas || !meter || !context) return undefined;
      const audioContext = new AudioContext();
      const source = audioContext.createMediaStreamSource(stream);
      const analyser = audioContext.createAnalyser();
      analyser.fftSize = 2048;
      source.connect(analyser);
      const samples = new Float32Array(analyser.fftSize);
      let frame = 0;
      let smoothedLevel = 0;
      function draw() {
        if (!canvas || !meter || !context) return;
        const ratio = window.devicePixelRatio || 1;
        const width = Math.round(canvas.clientWidth * ratio);
        const height = Math.round(canvas.clientHeight * ratio);
        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width;
          canvas.height = height;
        }
        analyser.getFloatTimeDomainData(samples);
        let peak = 0;
        context.clearRect(0, 0, width, height);
        context.strokeStyle = getComputedStyle(canvas).color;
        context.lineWidth = 2 * ratio;
        context.beginPath();
        for (const [index, sample] of samples.entries()) {
          peak = Math.max(peak, Math.abs(sample));
          const x = (index / (samples.length - 1)) * width;
          const y = (0.5 - sample * 0.5) * height;
          if (index === 0) context.moveTo(x, y);
          else context.lineTo(x, y);
        }
        context.stroke();
        const decibels = peak > 0 ? 20 * Math.log10(peak) : -60;
        const level = Math.min(1, Math.max(0, (decibels + 60) / 60));
        smoothedLevel = Math.max(level, smoothedLevel * 0.92);
        meter.style.transform = `scaleX(${smoothedLevel})`;
        meter.parentElement?.setAttribute("aria-valuenow", String(Math.round(smoothedLevel * 100)));
        frame = requestAnimationFrame(draw);
      }
      frame = requestAnimationFrame(draw);
      return function stopMonitoring() {
        cancelAnimationFrame(frame);
        source.disconnect();
        void audioContext.close();
      };
    },
    [stream],
  );

  return (
    <div className="mx-4 flex flex-col gap-3 rounded-ios-xl bg-ios-grouped-cell p-4">
      <canvas
        ref={canvasRef}

        aria-label={labels.waveform}
        className="h-24 w-full text-ios-tint"
      >
        {labels.waveform}
      </canvas>
      <div className="h-2 overflow-hidden rounded-full bg-ios-fill">
        <meter className="sr-only" aria-label={labels.level} min={0} max={100} value={0} />
        <div
          ref={meterRef}
          className="h-full origin-left scale-x-0 rounded-full bg-linear-to-r from-ios-green via-ios-yellow to-ios-red"
        />
      </div>
    </div>
  );
}
