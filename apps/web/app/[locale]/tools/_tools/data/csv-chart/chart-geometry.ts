/** Shortens a label to a number of characters, ending it with an ellipsis. */
export function truncateLabel(label: string, maximumCharacters: number) {
  const characters = Array.from(label);
  return characters.length > maximumCharacters
    ? `${characters.slice(0, maximumCharacters - 1).join("")}…`
    : label;
}

/** Maps a value from one range onto another, such as data values onto pixels. */
export function scaleLinear(domain: readonly [number, number], range: readonly [number, number]) {
  const [domainStart, domainEnd] = domain;
  const [rangeStart, rangeEnd] = range;
  const span = domainEnd - domainStart || 1;
  return function scale(value: number) {
    return rangeStart + ((value - domainStart) / span) * (rangeEnd - rangeStart);
  };
}

/**
 * The outline of a bar whose data end has rounded corners. `bandStart` and `thickness` run
 * across the bar; `base` and `end` run along it, in pixels.
 */
export function describeBar(
  orientation: "horizontal" | "vertical",
  bandStart: number,
  thickness: number,
  base: number,
  end: number,
  roundEnd: boolean,
) {
  const length = Math.abs(end - base);
  const radius = roundEnd ? Math.min(4, thickness / 2, length) : 0;
  const direction = end >= base ? 1 : -1;
  const bandEnd = bandStart + thickness;
  function point(band: number, along: number) {
    return orientation === "vertical" ? `${band},${along}` : `${along},${band}`;
  }
  return [
    `M${point(bandStart, base)}`,
    `L${point(bandStart, end - direction * radius)}`,
    `Q${point(bandStart, end)} ${point(bandStart + radius, end)}`,
    `L${point(bandEnd - radius, end)}`,
    `Q${point(bandEnd, end)} ${point(bandEnd, end - direction * radius)}`,
    `L${point(bandEnd, base)}`,
    "Z",
  ].join(" ");
}
