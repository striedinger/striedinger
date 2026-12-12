export interface PositionedText {
  readonly height: number;
  readonly str: string;
  readonly transform: readonly number[];
  readonly width: number;
}

export interface ViewRect {
  readonly height: number;
  readonly left: number;
  readonly top: number;
  readonly width: number;
}

export interface TextSearch {
  readonly caseSensitive: boolean;
  readonly query: string;
  readonly regex: boolean;
}

export function createSearchPattern(search: TextSearch): RegExp | undefined {
  if (!search.query) return undefined;
  const source = search.regex
    ? search.query
    : search.query.replaceAll(/[.*+?^${}()|[\]\\]/gu, "\\$&");
  try {
    const pattern = new RegExp(source, search.caseSensitive ? "gu" : "giu");
    return pattern.test("") ? undefined : new RegExp(source, pattern.flags);
  } catch {
    return undefined;
  }
}

export function findTextMatches(items: readonly PositionedText[], pattern: Readonly<RegExp>) {
  let text = "";
  const owners: { readonly item: number; readonly offset: number }[] = [];
  for (const [itemIndex, item] of items.entries()) {
    for (let offset = 0; offset < item.str.length; offset += 1) {
      owners.push({ item: itemIndex, offset });
    }
    text += item.str;
  }
  const matches: {
    readonly segments: readonly {
      readonly end: number;
      readonly item: number;
      readonly start: number;
    }[];
    readonly text: string;
  }[] = [];
  for (const match of text.matchAll(
    new RegExp(pattern.source, pattern.flags.includes("g") ? pattern.flags : `${pattern.flags}g`),
  )) {
    const start = match.index;
    const end = start + match[0].length;
    const segments: { end: number; readonly item: number; readonly start: number }[] = [];
    for (let position = start; position < end; position += 1) {
      const owner = owners[position];
      if (!owner) continue;
      const last = segments.at(-1);
      if (last?.item === owner.item) last.end = owner.offset + 1;
      else segments.push({ end: owner.offset + 1, item: owner.item, start: owner.offset });
    }
    matches.push({ segments, text: match[0] });
  }
  return matches;
}

export function getTextRunRect(
  item: PositionedText,
  start: number,
  end: number,
  viewport: readonly number[],
  padding = 1,
): ViewRect {
  const [a = 1, b = 0, c = 0, d = 1, e = 0, f = 0] = item.transform;
  const directionLength = Math.hypot(a, b) || 1;
  const directionX = a / directionLength;
  const directionY = b / directionLength;
  const fontHeight = item.height || Math.hypot(c, d) || 10;
  const length = Math.max(item.str.length, 1);
  const startDistance = (item.width * start) / length;
  const endDistance = (item.width * end) / length;
  const upX = -directionY * fontHeight;
  const upY = directionX * fontHeight;
  const corners = [
    [startDistance, -0.25],
    [endDistance, -0.25],
    [startDistance, 1],
    [endDistance, 1],
  ].map(function locateCorner([distance = 0, rise = 0]: readonly number[]) {
    const x = e + directionX * distance + upX * rise;
    const y = f + directionY * distance + upY * rise;
    const [va = 1, vb = 0, vc = 0, vd = 1, ve = 0, vf = 0] = viewport;
    return { x: va * x + vc * y + ve, y: vb * x + vd * y + vf };
  });
  const xs = corners.map(function getX(corner: { readonly x: number; readonly y: number }) {
    return corner.x;
  });
  const ys = corners.map(function getY(corner: { readonly x: number; readonly y: number }) {
    return corner.y;
  });
  const left = Math.min(...xs) - padding;
  const top = Math.min(...ys) - padding;
  return {
    height: Math.max(...ys) + padding - top,
    left,
    top,
    width: Math.max(...xs) + padding - left,
  };
}

export function toCanvasRect(
  rect: ViewRect,
  scale: number,
  canvasWidth: number,
  canvasHeight: number,
) {
  const left = Math.max(0, Math.floor(rect.left * scale));
  const top = Math.max(0, Math.floor(rect.top * scale));
  const right = Math.min(canvasWidth, Math.ceil((rect.left + rect.width) * scale));
  const bottom = Math.min(canvasHeight, Math.ceil((rect.top + rect.height) * scale));
  return { height: Math.max(0, bottom - top), left, top, width: Math.max(0, right - left) };
}
