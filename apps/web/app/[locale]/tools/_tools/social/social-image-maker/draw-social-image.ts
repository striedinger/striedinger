import type { SocialSize } from "../shared/social-sizes";

import { hasText } from "../../../../../../lib/values";
import { drawBlurredImage, placeImage } from "../shared/image-placement";
import { fitTextBlock } from "./fit-text";
import { fontStacks, gradientPresets, type SocialDesign } from "./social-design";

export interface DesignImages {
  readonly background: ImageBitmap | null;
  readonly logo: ImageBitmap | null;
}

interface Box {
  readonly height: number;
  readonly width: number;
  readonly x: number;
  readonly y: number;
}

export function drawSocialImage<Context extends CanvasRenderingContext2D>(
  context: Context,
  size: SocialSize,
  design: SocialDesign,
  images: DesignImages,
): Context {
  const { width, height } = size;
  const base = Math.min(width, height);
  context.clearRect(0, 0, width, height);
  drawBackground(context, width, height, design, images.background);

  const content = findContentBox(size);
  const padding = base * 0.07;
  const inner: Box = {
    x: content.x + padding,
    y: content.y + padding,
    width: content.width - padding * 2,
    height: content.height - padding * 2,
  };

  const logoSize = images.logo ? base * 0.14 * design.logoScale : 0;
  if (images.logo) drawLogo(context, images.logo, inner, logoSize, design);

  const font = fontStacks[design.font];
  const badgeSize = base * 0.042;
  const badgeHeight = design.badge.trim() === "" ? 0 : badgeSize * 2.1;
  const badgeGap = badgeHeight > 0 ? badgeSize * 1.1 : 0;
  const block = fitTextBlock({
    autoFit: design.autoFit,
    headline: design.headline,
    subtitle: design.subtitle,
    maxWidth: inner.width,
    maxHeight: Math.max(
      base * 0.1,
      inner.height - badgeHeight - badgeGap - (images.logo ? logoSize + padding * 0.5 : 0),
    ),
    maxSize: base * 0.15 * design.textScale,
    minSize: base * 0.035,
    lineHeight: 1.1,
    subtitleLineHeight: 1.3,
    subtitleRatio: 0.38,
    measureHeadline: function measureHeadline(text, fontSize) {
      context.font = `${design.weight} ${fontSize}px ${font}`;
      return context.measureText(text).width;
    },
    measureSubtitle: function measureSubtitle(text, fontSize) {
      context.font = `400 ${fontSize}px ${font}`;
      return context.measureText(text).width;
    },
  });

  const totalHeight = badgeHeight + badgeGap + block.height;
  let y =
    design.vertical === "top"
      ? inner.y +
        (images.logo && design.logoPosition.startsWith("top") ? logoSize + padding * 0.5 : 0)
      : design.vertical === "bottom"
        ? inner.y +
          inner.height -
          totalHeight -
          (images.logo && design.logoPosition.startsWith("bottom") ? logoSize + padding * 0.5 : 0)
        : inner.y + (inner.height - totalHeight) / 2;
  const anchorX =
    design.align === "left"
      ? inner.x
      : design.align === "right"
        ? inner.x + inner.width
        : inner.x + inner.width / 2;

  if (badgeHeight > 0) {
    drawBadge(context, design, font, badgeSize, badgeHeight, anchorX, y);
    y += badgeHeight + badgeGap;
  }

  context.save();
  context.textAlign = design.align;
  context.textBaseline = "top";
  context.fillStyle = design.textColor;
  if (design.shadow) {
    context.shadowColor = "rgb(0 0 0 / 0.38)";
    context.shadowBlur = base * 0.025;
    context.shadowOffsetY = base * 0.006;
  }
  context.font = `${design.weight} ${block.headlineSize}px ${font}`;
  for (const line of block.headlineLines) {
    context.fillText(line, anchorX, y + block.headlineSize * 0.05);
    y += block.headlineSize * 1.1;
  }
  y += block.gap;
  context.font = `400 ${block.subtitleSize}px ${font}`;
  context.globalAlpha = 0.88;
  for (const line of block.subtitleLines) {
    context.fillText(line, anchorX, y + block.subtitleSize * 0.1);
    y += block.subtitleSize * 1.3;
  }
  context.restore();

  return context;
}

function findContentBox(size: SocialSize): Box {
  const textGuide = size.zones.find(function isTextGuide(zone) {
    return zone.label === "Safe for text and logos";
  });
  if (textGuide) {
    return {
      x: textGuide.x * size.width,
      y: textGuide.y * size.height,
      width: textGuide.width * size.width,
      height: textGuide.height * size.height,
    };
  }
  let top = 0;
  let bottom = 1;
  for (const zone of size.zones) {
    if (zone.kind !== "cover" || zone.shape !== "rect" || zone.width < 1) continue;
    if (zone.y === 0) top = Math.max(top, zone.height);
    else if (zone.y + zone.height >= 0.999) bottom = Math.min(bottom, zone.y);
  }
  return { x: 0, y: top * size.height, width: size.width, height: (bottom - top) * size.height };
}

function drawBackground<Context extends CanvasRenderingContext2D>(
  context: Context,
  width: number,
  height: number,
  design: SocialDesign,
  image: ImageBitmap | null,
): Context {
  context.fillStyle = design.backgroundColor;
  context.fillRect(0, 0, width, height);
  if (design.backgroundKind === "gradient") {
    const preset =
      gradientPresets.find(function isPreset(candidate) {
        return candidate.id === design.gradientId;
      }) ?? gradientPresets[0];
    if (!preset) return context;
    const radians = ((preset.angle - 90) * Math.PI) / 180;
    const half = (Math.abs(width * Math.cos(radians)) + Math.abs(height * Math.sin(radians))) / 2;
    const centerX = width / 2;
    const centerY = height / 2;
    const gradient = context.createLinearGradient(
      centerX - Math.cos(radians) * half,
      centerY - Math.sin(radians) * half,
      centerX + Math.cos(radians) * half,
      centerY + Math.sin(radians) * half,
    );
    for (const [index, stop] of preset.stops.entries()) {
      gradient.addColorStop(
        preset.stops.length === 1 ? 0 : index / (preset.stops.length - 1),
        stop,
      );
    }
    context.fillStyle = gradient;
    context.fillRect(0, 0, width, height);
    if (hasText(preset.glow)) {
      const glow = context.createRadialGradient(
        width * 0.8,
        height * 0.15,
        0,
        width * 0.8,
        height * 0.15,
        Math.max(width, height) * 0.7,
      );
      glow.addColorStop(0, preset.glow);
      glow.addColorStop(1, "rgb(0 0 0 / 0)");
      context.fillStyle = glow;
      context.fillRect(0, 0, width, height);
    }
    return context;
  }
  if (design.backgroundKind === "image" && image) {
    const placement = placeImage(
      image.width,
      image.height,
      width,
      height,
      design.imageFit,
      design.imageFocusX,
      design.imageFocusY,
    );
    const blur = (design.imageBlur * Math.min(width, height)) / 1080;
    if (design.imageFit === "contain" && blur > 0) {
      drawBlurredImage(
        context,
        image,
        placeImage(image.width, image.height, width, height, "cover"),
        blur * 2 + 12,
      );
      context.drawImage(image, placement.x, placement.y, placement.width, placement.height);
    } else {
      drawBlurredImage(context, image, placement, blur);
    }
    if (design.imageDim > 0) {
      context.fillStyle = `rgb(0 0 0 / ${design.imageDim})`;
      context.fillRect(0, 0, width, height);
    }
  }

  return context;
}

function drawLogo<ContextType extends CanvasRenderingContext2D>(
  context: Readonly<ContextType>,
  logo: ImageBitmap,
  inner: Box,
  logoSize: number,
  design: SocialDesign,
) {
  const x = design.logoPosition.endsWith("left") ? inner.x : inner.x + inner.width - logoSize;
  const y = design.logoPosition.startsWith("top") ? inner.y : inner.y + inner.height - logoSize;
  const placement = placeImage(
    logo.width,
    logo.height,
    logoSize,
    logoSize,
    design.logoShape === "circle" ? "cover" : "contain",
  );
  context.save();
  if (design.logoShape === "circle") {
    context.beginPath();
    context.arc(x + logoSize / 2, y + logoSize / 2, logoSize / 2, 0, Math.PI * 2);
    context.clip();
  }
  context.drawImage(logo, x + placement.x, y + placement.y, placement.width, placement.height);
  context.restore();
}

function drawBadge<Context extends CanvasRenderingContext2D>(
  context: Context,
  design: SocialDesign,
  font: string,
  badgeSize: number,
  badgeHeight: number,
  anchorX: number,
  y: number,
): Context {
  const text = design.badge.trim().toLocaleUpperCase();
  context.save();
  context.font = `700 ${badgeSize}px ${font}`;
  const textWidth = context.measureText(text).width;
  const badgeWidth = textWidth + badgeSize * 1.6;
  const x =
    design.align === "left"
      ? anchorX
      : design.align === "right"
        ? anchorX - badgeWidth
        : anchorX - badgeWidth / 2;
  context.fillStyle = design.badgeColor;
  context.beginPath();
  context.roundRect(x, y, badgeWidth, badgeHeight, badgeHeight / 2);
  context.fill();
  context.fillStyle = design.badgeTextColor;
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(text, x + badgeWidth / 2, y + badgeHeight / 2 + badgeSize * 0.04);
  context.restore();

  return context;
}
