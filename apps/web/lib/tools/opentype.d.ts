declare module "opentype.js" {
  interface OpentypeLocalizedNames {
    readonly [language: string]: string | undefined;
  }

  interface OpentypePath {
    toPathData: (options?: Readonly<number | { decimalPlaces?: number }>) => string;
  }

  interface OpentypeGlyph {
    readonly advanceWidth?: number;
    getBoundingBox: () => { x1: number; x2: number; y1: number; y2: number };
    getPath: (x?: number, y?: number, fontSize?: number) => OpentypePath;
    readonly index: number;
    readonly leftSideBearing?: number;
    readonly name?: string | null;
    readonly unicode?: number;
    readonly unicodes: readonly number[];
  }

  interface OpentypeAxis {
    readonly defaultValue: number;
    readonly maxValue: number;
    readonly minValue: number;
    readonly name?: OpentypeLocalizedNames;
    readonly tag: string;
  }

  interface OpentypeFeatureList {
    readonly features?: readonly { readonly tag: string }[];
  }

  interface OpentypeFont {
    readonly ascender: number;
    readonly descender: number;
    getEnglishName: (name: string) => string | undefined;
    readonly glyphs: { get: (index: number) => OpentypeGlyph; readonly length: number };
    readonly numGlyphs: number;
    readonly outlinesFormat: string;
    readonly tables: {
      readonly cmap?: { readonly glyphIndexMap?: Readonly<Record<string, number>> };
      readonly fvar?: { readonly axes?: readonly OpentypeAxis[] };
      readonly gpos?: OpentypeFeatureList;
      readonly gsub?: OpentypeFeatureList;
      readonly os2?: { readonly usWeightClass?: number; readonly usWidthClass?: number };
    };
    readonly unitsPerEm: number;
  }

  export function parse(
    buffer: ArrayBuffer,
    options?: Readonly<{ lowMemory?: boolean }>,
  ): OpentypeFont;
  export type { OpentypeAxis, OpentypeFont, OpentypeGlyph };
}
