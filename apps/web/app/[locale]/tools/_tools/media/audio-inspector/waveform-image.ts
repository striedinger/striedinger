const waveformStyles = ["bars", "mirror", "line"] as const;
export type WaveformStyle = (typeof waveformStyles)[number];

export interface WaveformImageOptions {
  readonly background: string | null;
  readonly barGap: number;
  readonly barWidth: number;
  readonly color: string;
  readonly height: number;
  readonly style: WaveformStyle;
  readonly width: number;
}

interface WaveformShape {
  readonly bars: readonly {
    readonly height: number;
    readonly width: number;
    readonly x: number;
    readonly y: number;
  }[];
  readonly path: string;
}

function resampleLevels(levels: Readonly<Float32Array>, count: number) {
  const result = new Float32Array(count);
  for (let index = 0; index < count; index += 1) {
    const start = Math.floor((index * levels.length) / count);
    const end = Math.max(start + 1, Math.floor(((index + 1) * levels.length) / count));
    let level = 0;
    for (let source = start; source < end; source += 1)
      level = Math.max(level, levels[source] ?? 0);
    result[index] = level;
  }
  return result;
}

function round(value: number) {
  return Math.round(value * 100) / 100;
}

function layoutWaveform(
  levels: Readonly<Float32Array>,
  options: WaveformImageOptions,
): WaveformShape {
  const loudest = levels.reduce(function largest(current, value) {
    return Math.max(current, value);
  }, 0);
  const scale = loudest > 0 ? 1 / loudest : 0;
  const middle = options.height / 2;
  if (options.style === "bars") {
    const pitch = Math.max(1, options.barWidth + options.barGap);
    const count = Math.max(1, Math.floor((options.width + options.barGap) / pitch));
    const bars = Array.from(resampleLevels(levels, count), function createBar(level, index) {
      const height = Math.max(options.barWidth, level * scale * options.height);
      return {
        height: round(height),
        width: options.barWidth,
        x: round(index * pitch),
        y: round(middle - height / 2),
      };
    });
    return { bars, path: "" };
  }
  const points = resampleLevels(levels, Math.max(2, Math.round(options.width / 2)));
  const step = options.width / (points.length - 1);
  const top = Array.from(points, function topPoint(level, index) {
    return `${round(index * step)},${round(middle - level * scale * middle)}`;
  });
  if (options.style === "line") return { bars: [], path: `M${top.join("L")}` };
  const bottom = Array.from(points, function bottomPoint(level, index) {
    return `${round(index * step)},${round(middle + level * scale * middle)}`;
  }).toReversed();
  return { bars: [], path: `M${top.join("L")}L${bottom.join("L")}Z` };
}

function escapeAttribute(value: string) {
  return value.replaceAll(/[&"<>]/gu, function escape(character) {
    return `&#${character.codePointAt(0) ?? 0};`;
  });
}

export function createWaveformSvg(levels: Readonly<Float32Array>, options: WaveformImageOptions) {
  const shape = layoutWaveform(levels, options);
  const color = escapeAttribute(options.color);
  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${options.width}" height="${options.height}" viewBox="0 0 ${options.width} ${options.height}">`,
  ];
  if (options.background !== null) {
    parts.push(`<rect width="100%" height="100%" fill="${escapeAttribute(options.background)}"/>`);
  }
  const radius = round(options.barWidth / 2);
  for (const bar of shape.bars) {
    parts.push(
      `<rect x="${bar.x}" y="${bar.y}" width="${bar.width}" height="${bar.height}" rx="${radius}" fill="${color}"/>`,
    );
  }
  if (shape.path) {
    parts.push(
      options.style === "line"
        ? `<path d="${shape.path}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`
        : `<path d="${shape.path}" fill="${color}"/>`,
    );
  }
  parts.push("</svg>");
  return parts.join("");
}

export function drawWaveformImage<Context extends CanvasRenderingContext2D>(
  context: Context,
  levels: Readonly<Float32Array>,
  options: WaveformImageOptions,
): Context {
  const shape = layoutWaveform(levels, options);
  context.clearRect(0, 0, options.width, options.height);
  if (options.background !== null) {
    context.fillStyle = options.background;
    context.fillRect(0, 0, options.width, options.height);
  }
  context.fillStyle = options.color;
  context.strokeStyle = options.color;
  for (const bar of shape.bars) {
    context.beginPath();
    context.roundRect(bar.x, bar.y, bar.width, bar.height, options.barWidth / 2);
    context.fill();
  }
  if (shape.path) {
    const path = new Path2D(shape.path);
    if (options.style === "line") {
      context.lineWidth = 2;
      context.lineJoin = "round";
      context.stroke(path);
    } else {
      context.beginPath();
      context.save();
      context.clip(path);
      context.fillRect(0, 0, options.width, options.height);
      context.restore();
    }
  }

  return context;
}
