import sharp from "sharp";
import "server-only";

import { hasText } from "../../../lib/values";

type FontWeight = 500 | 700;

interface ImageFont {
  readonly name: string;
  readonly data: ArrayBuffer;
  readonly weight: FontWeight;
  readonly style: "normal";
}

const requestTimeoutMs = 3_000;
const backdropSampleWidth = 32;
const maximumCachedFonts = 64;
const scriptFonts = [
  { family: "Noto Sans JP", pattern: /[぀-ヿ]/u },
  { family: "Noto Sans SC", pattern: /[一-鿿]/u },
  { family: "Noto Sans KR", pattern: /[가-힯]/u },
  { family: "Noto Sans Arabic", pattern: /[؀-ۿ]/u },
  { family: "Noto Sans Hebrew", pattern: /[֐-׿]/u },
  { family: "Noto Sans Thai", pattern: /[฀-๿]/u },
  { family: "Noto Sans Devanagari", pattern: /[ऀ-ॿ]/u },
];

const fontCache = new Map<string, Promise<ArrayBuffer | null>>();

export async function loadListeningImageFonts(textByWeight: Record<FontWeight, string>) {
  const requests = ([500, 700] as const).flatMap(function requestWeight(weight) {
    const text = textByWeight[weight];
    const families = [
      "Inter",
      ...scriptFonts
        .filter(function isNeeded<
          FontType extends { readonly family: string; readonly pattern: RegExp },
        >(font: Readonly<FontType>) {
          return font.pattern.test(text);
        })
        .map(function getFamily<
          FontType extends { readonly family: string; readonly pattern: RegExp },
        >(font: Readonly<FontType>) {
          return font.family;
        }),
    ];
    return families.map(async function loadFamily(family): Promise<ImageFont | null> {
      const data = await loadFontSubset(family, weight, text);
      return data ? { name: family, data, weight, style: "normal" } : null;
    });
  });
  return (await Promise.all(requests)).filter(function isLoaded(font) {
    return font !== null;
  });
}

function loadFontSubset(family: string, weight: FontWeight, text: string) {
  const characters = [...new Set(text)].join("");
  const key = `${family}|${weight}|${characters}`;
  let font = fontCache.get(key);
  if (!font) {
    if (fontCache.size >= maximumCachedFonts) fontCache.clear();
    font = fetchFontSubset(family, weight, characters).then(function forgetFailure(data) {
      if (!data) fontCache.delete(key);
      return data;
    });
    fontCache.set(key, font);
  }
  return font;
}

async function fetchFontSubset(family: string, weight: FontWeight, characters: string) {
  try {
    const cssUrl = new URL("https://fonts.googleapis.com/css2");
    cssUrl.searchParams.set("family", `${family}:wght@${weight}`);
    cssUrl.searchParams.set("text", characters);
    const css = await fetchWithTimeout(cssUrl).then(function readCss(response) {
      return response.ok ? response.text() : "";
    });
    const fontUrl = css.match(
      /src: url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\) format\('(?:opentype|truetype)'\)/u,
    )?.[1];
    if (!hasText(fontUrl)) return null;
    const response = await fetchWithTimeout(fontUrl);
    return response.ok ? await response.arrayBuffer() : null;
  } catch {
    return null;
  }
}

export async function loadArtwork(
  url: string,
  backdropSize: { readonly width: number; readonly height: number },
) {
  if (!url) return null;
  try {
    const response = await fetchWithTimeout(url);
    const contentType = response.headers.get("content-type") ?? "";
    if (!response.ok || !contentType.startsWith("image/")) return null;
    const cover = Buffer.from(await response.arrayBuffer());
    const tinyBackdrop = await sharp(cover)
      .resize(
        backdropSampleWidth,
        Math.round((backdropSampleWidth * backdropSize.height) / backdropSize.width),
        {
          fit: "cover",
        },
      )
      .blur(1.5)
      .modulate({ saturation: 1.5 })
      .toBuffer();
    const backdrop = await sharp(tinyBackdrop)
      .resize(backdropSize.width, backdropSize.height, { kernel: "cubic" })
      .jpeg({ quality: 80 })
      .toBuffer();
    return {
      cover: `data:${contentType};base64,${cover.toString("base64")}`,
      backdrop: `data:image/jpeg;base64,${backdrop.toString("base64")}`,
    };
  } catch {
    return null;
  }
}

function fetchWithTimeout(url: Readonly<string | URL>) {
  return fetch(url, { cache: "no-store", signal: AbortSignal.timeout(requestTimeoutMs) });
}
