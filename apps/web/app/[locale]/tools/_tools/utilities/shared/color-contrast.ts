function channelLuminance(channel: number) {
  const value = channel / 255;
  return value <= 0.039_28 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

/** The WCAG relative luminance of a `#rrggbb` color. */
function getRelativeLuminance(hexColor: string) {
  const value = Number.parseInt(hexColor.replace("#", "").padEnd(6, "0").slice(0, 6), 16);
  const red = channelLuminance((value >> 16) & 255);
  const green = channelLuminance((value >> 8) & 255);
  const blue = channelLuminance(value & 255);
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

/** The WCAG contrast ratio between two `#rrggbb` colors, from 1 to 21. */
function getContrastRatio(first: string, second: string) {
  const firstLuminance = getRelativeLuminance(first);
  const secondLuminance = getRelativeLuminance(second);
  const lighter = Math.max(firstLuminance, secondLuminance);
  const darker = Math.min(firstLuminance, secondLuminance);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Whether scanners will likely read dark-on-light codes in these colors: enough contrast,
 * and bars darker than the background.
 */
export function isScannableColorPair(foreground: string, background: string) {
  return (
    getContrastRatio(foreground, background) >= 4 &&
    getRelativeLuminance(foreground) < getRelativeLuminance(background)
  );
}
