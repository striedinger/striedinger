import type { GradientDesign, MeshDesign, NoiseDesign, PatternDesign } from "./background-design";

import { toSvgDataUri } from "../generators-shared/svg-data-uri";

function round(value: number) {
  return Number(value.toFixed(2));
}

/** A hex color with zero alpha, so fades blend toward the color itself rather than black. */
export function toTransparent(hex: string) {
  return `${hex.slice(0, 7)}00`;
}

/** Mesh gradients as stacked radial gradients over a base color. */
export function createMeshCss(mesh: MeshDesign) {
  const layers = mesh.points.map(function createLayer(point) {
    return `radial-gradient(at ${round(point.x)}% ${round(point.y)}%, ${point.color} 0px, ${toTransparent(point.color)} ${mesh.spread}%)`;
  });
  return `background-color: ${mesh.base};\nbackground-image:\n  ${layers.join(",\n  ")};`;
}

function sortStops(gradient: GradientDesign) {
  return gradient.stops.toSorted(function byPosition(first, second) {
    return first.position - second.position;
  });
}

/** The CSS `background-image` value for a linear or radial gradient. */
export function createGradientImage(gradient: GradientDesign) {
  const stops = sortStops(gradient)
    .map(function describeStop(stop) {
      return `${stop.color} ${round(stop.position)}%`;
    })
    .join(", ");
  if (gradient.kind === "linear") return `linear-gradient(${round(gradient.angle)}deg, ${stops})`;
  const shape = gradient.kind === "radial-circle" ? "circle" : "ellipse";
  return `radial-gradient(${shape} at 50% 50%, ${stops})`;
}

/** Where a CSS linear gradient starts and ends on a box, as canvas gradients need it. */
export function getLinearGradientLine(angle: number, width: number, height: number) {
  const radians = (angle * Math.PI) / 180;
  const directionX = Math.sin(radians);
  const directionY = -Math.cos(radians);
  const length = Math.abs(width * directionX) + Math.abs(height * directionY);
  const centerX = width / 2;
  const centerY = height / 2;
  return {
    x0: centerX - (directionX * length) / 2,
    y0: centerY - (directionY * length) / 2,
    x1: centerX + (directionX * length) / 2,
    y1: centerY + (directionY * length) / 2,
  };
}

interface PatternTile {
  content: string;
  height: number;
  width: number;
}

function createPatternTile(pattern: PatternDesign, unit: number): PatternTile {
  const size = pattern.scale * unit;
  const thickness = Math.max(0.5, pattern.thickness * unit);
  const color = pattern.foreground;
  const stroke = `fill="none" stroke="${color}" stroke-width="${round(thickness)}"`;
  switch (pattern.type) {
    case "dots":
      return {
        width: size,
        height: size,
        content: `<circle cx="${round(size / 2)}" cy="${round(size / 2)}" r="${round(thickness)}" fill="${color}"/>`,
      };
    case "polka":
      return {
        width: size,
        height: size,
        content: `<circle cx="${round(size / 4)}" cy="${round(size / 4)}" r="${round(thickness)}" fill="${color}"/><circle cx="${round((size * 3) / 4)}" cy="${round((size * 3) / 4)}" r="${round(thickness)}" fill="${color}"/>`,
      };
    case "grid":
      return {
        width: size,
        height: size,
        content: `<rect width="${round(size)}" height="${round(thickness)}" fill="${color}"/><rect width="${round(thickness)}" height="${round(size)}" fill="${color}"/>`,
      };
    case "stripes":
    case "diagonal":
      return {
        width: size,
        height: size,
        content: `<rect width="${round(size)}" height="${round(thickness)}" fill="${color}"/>`,
      };
    case "checks":
      return {
        width: size * 2,
        height: size * 2,
        content: `<rect width="${round(size)}" height="${round(size)}" fill="${color}"/><rect x="${round(size)}" y="${round(size)}" width="${round(size)}" height="${round(size)}" fill="${color}"/>`,
      };
    case "waves": {
      const height = size / 2;
      return {
        width: size,
        height,
        content: `<path d="M0 ${round(height / 2)} Q ${round(size / 4)} 0 ${round(size / 2)} ${round(height / 2)} T ${round(size)} ${round(height / 2)}" ${stroke}/>`,
      };
    }
    case "zigzag": {
      const height = size / 2;
      return {
        width: size,
        height,
        content: `<polyline points="0,${round(height * 0.75)} ${round(size / 2)},${round(height * 0.25)} ${round(size)},${round(height * 0.75)}" ${stroke} stroke-linejoin="miter"/>`,
      };
    }
    case "triangles": {
      const height = (size * Math.sqrt(3)) / 2;
      return {
        width: size,
        height,
        content: `<path d="M0 ${round(height)} L${round(size / 2)} 0 L${round(size)} ${round(height)} Z" fill="${color}"/>`,
      };
    }
    case "hexagons": {
      const radius = size / 2;
      const width = Math.sqrt(3) * radius;
      const half = width / 2;
      return {
        width,
        height: radius * 3,
        content: `<path d="M${round(half)} 0 L${round(width)} ${round(radius / 2)} L${round(width)} ${round(radius * 1.5)} L${round(half)} ${round(radius * 2)} L0 ${round(radius * 1.5)} L0 ${round(radius / 2)} Z M${round(half)} ${round(radius * 2)} L${round(half)} ${round(radius * 3)}" ${stroke}/>`,
      };
    }
  }
}

/** The pattern as a full SVG, sized in pixels or, without a size, filling whatever it covers. */
export function createPatternSvg(
  pattern: PatternDesign,
  size?: { height: number; unit: number; width: number },
) {
  const tile = createPatternTile(pattern, size?.unit ?? 1);
  const rotation = pattern.rotation + (pattern.type === "diagonal" ? 45 : 0);
  const dimensions = size
    ? `width="${size.width}" height="${size.height}"`
    : 'width="100%" height="100%"';
  return `<svg xmlns="http://www.w3.org/2000/svg" ${dimensions}><defs><pattern id="p" width="${round(tile.width)}" height="${round(tile.height)}" patternUnits="userSpaceOnUse" patternTransform="rotate(${round(rotation)})">${tile.content}</pattern></defs><rect width="100%" height="100%" fill="${pattern.background}"/><rect width="100%" height="100%" fill="url(#p)"/></svg>`;
}

/** Pure CSS gradients where they can draw the pattern, otherwise an inline SVG. */
export function createPatternCss(pattern: PatternDesign) {
  const { background, foreground: color, scale: size, thickness } = pattern;
  if (pattern.type === "stripes" || pattern.type === "diagonal") {
    const angle = 180 + pattern.rotation + (pattern.type === "diagonal" ? 45 : 0);
    return `background-color: ${background};\nbackground-image: repeating-linear-gradient(${round(angle)}deg, ${color} 0 ${thickness}px, ${toTransparent(background)} ${thickness}px ${size}px);`;
  }
  if (pattern.rotation % 360 === 0) {
    const dot = `${color} ${thickness}px, ${toTransparent(color)} ${round(thickness + 0.5)}px`;
    switch (pattern.type) {
      case "dots":
        return `background-color: ${background};\nbackground-image: radial-gradient(circle, ${dot});\nbackground-size: ${size}px ${size}px;`;
      case "polka":
        return `background-color: ${background};\nbackground-image: radial-gradient(circle at ${round(size / 4)}px ${round(size / 4)}px, ${dot}), radial-gradient(circle at ${round((size * 3) / 4)}px ${round((size * 3) / 4)}px, ${dot});\nbackground-size: ${size}px ${size}px;`;
      case "grid":
        return `background-color: ${background};\nbackground-image: linear-gradient(${color} ${thickness}px, ${toTransparent(color)} ${thickness}px), linear-gradient(90deg, ${color} ${thickness}px, ${toTransparent(color)} ${thickness}px);\nbackground-size: ${size}px ${size}px;`;
      case "checks":
        return `background-color: ${background};\nbackground-image: conic-gradient(${color} 25%, ${toTransparent(color)} 0 50%, ${color} 0 75%, ${toTransparent(color)} 0);\nbackground-size: ${size * 2}px ${size * 2}px;`;
      case "hexagons":
      case "triangles":
      case "waves":
      case "zigzag":
        break;
    }
  }
  return `background-color: ${background};\nbackground-image: url("${toSvgDataUri(createPatternSvg(pattern))}");\nbackground-size: cover;`;
}

function toTurbulenceFrequency(frequency: number) {
  return round(0.05 + (frequency / 100) * 1.45);
}

/**
 * Grain from SVG `feTurbulence`, tiny enough to inline in CSS. A unit below 1 draws a smaller
 * preview with the same look.
 */
export function createTurbulenceSvg(noise: NoiseDesign, width: number, height: number, unit = 1) {
  const desaturate = noise.colored ? "" : '<feColorMatrix type="saturate" values="0"/>';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><filter id="n" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="${round(toTurbulenceFrequency(noise.frequency) / unit)}" numOctaves="3" seed="${noise.seed}" stitchTiles="stitch"/>${desaturate}</filter><rect width="100%" height="100%" fill="${noise.base}"/><rect width="100%" height="100%" filter="url(#n)" opacity="${round(noise.opacity / 100)}"/></svg>`;
}

/** Turbulence noise as a repeating 256 px CSS tile. */
export function createTurbulenceCss(noise: NoiseDesign) {
  return `background-color: ${noise.base};\nbackground-image: url("${toSvgDataUri(createTurbulenceSvg(noise, 256, 256))}");\nbackground-size: 256px 256px;`;
}
