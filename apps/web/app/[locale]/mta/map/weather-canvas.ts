import type { Precipitation } from "./types";

import {
  rainFragmentShader,
  rainVertexShader,
  snowFragmentShader,
  snowVertexShader,
} from "./weather-shaders";
import { createShaderProgram } from "./webgl-program";

const frameMilliseconds = 1_000 / 32;
const highestPixelRatio = 1.5;
const referenceArea = 650_000;
const particleCounts = { rain: 780, snow: 420 } as const;
const identityMatrix = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

export function animatePrecipitation<CanvasType extends HTMLCanvasElement>(
  canvas: Readonly<CanvasType>,
  { kind, intensity }: Precipitation,
  eastwardWind: number,
  isDark: boolean,
): () => void {
  const gl = canvas.getContext("webgl2", { alpha: true, antialias: false, depth: false });
  if (!gl || gl.isContextLost()) return function skipCleanup() {};
  const context = gl;
  const program =
    kind === "snow"
      ? createShaderProgram(context, snowVertexShader, snowFragmentShader)
      : createShaderProgram(context, rainVertexShader, rainFragmentShader);
  const startTime = performance.now();
  let lastFrameTime = Number.NEGATIVE_INFINITY;
  let frameId = requestAnimationFrame(paintFrame);
  context.enable(context.BLEND);
  context.blendFunc(context.ONE, context.ONE_MINUS_SRC_ALPHA);

  function resizeCanvas(): number {
    const ratio = Math.min(window.devicePixelRatio, highestPixelRatio);
    const width = Math.round(canvas.clientWidth * ratio);
    const height = Math.round(canvas.clientHeight * ratio);
    if (canvas.width !== width || canvas.height !== height)
      Object.assign(canvas, { width, height });
    return ratio;
  }

  function paintFrame(time: number) {
    frameId = requestAnimationFrame(paintFrame);
    if (time - lastFrameTime < frameMilliseconds) return;
    lastFrameTime = time;
    const ratio = resizeCanvas();
    context.viewport(0, 0, canvas.width, canvas.height);
    context.clear(context.COLOR_BUFFER_BIT);
    program.bind(identityMatrix, {
      u_time: (time - startTime) / 1_000 + 20,
      u_viewWidth: canvas.width,
      u_viewHeight: canvas.height,
      u_wind: Math.max(-14, Math.min(14, eastwardWind)),
      u_ratio: ratio,
      u_dark: Number(isDark),
    });
    const area = (canvas.clientWidth * canvas.clientHeight) / referenceArea;
    const count = Math.round(particleCounts[kind] * intensity * Math.min(2.5, area));
    context.drawArraysInstanced(context.TRIANGLE_STRIP, 0, 4, count);
  }

  return function stopPrecipitation() {
    cancelAnimationFrame(frameId);
    context.clear(context.COLOR_BUFFER_BIT);
  };
}
