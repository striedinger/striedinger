declare module "gifenc" {
  export type GifPalette = readonly (readonly number[])[];

  export interface QuantizeOptions {
    clearAlpha?: boolean;
    clearAlphaColor?: number;
    clearAlphaThreshold?: number;
    format?: "rgb565" | "rgb444" | "rgba4444";
    oneBitAlpha?: boolean | number;
  }

  export interface WriteFrameOptions {
    delay?: number;
    dispose?: number;
    first?: boolean;
    palette?: GifPalette;
    repeat?: number;
    transparent?: boolean;
    transparentIndex?: number;
  }

  export interface GifEncoderStream {
    bytes(): Uint8Array<ArrayBuffer>;
    bytesView(): Uint8Array<ArrayBuffer>;
    finish(): void;
    writeFrame<OptionsType extends WriteFrameOptions>(
      index: Readonly<Uint8Array>,
      width: number,
      height: number,
      options?: Readonly<OptionsType>,
    ): void;
  }

  export function GIFEncoder(
    options?: Readonly<{
      auto?: boolean;
      initialCapacity?: number;
    }>,
  ): GifEncoderStream;
  export function quantize(
    rgba: Readonly<Uint8Array | Uint8ClampedArray>,
    maxColors: number,
    options?: Readonly<QuantizeOptions>,
  ): GifPalette;
  export function applyPalette<PaletteType extends GifPalette>(
    rgba: Readonly<Uint8Array | Uint8ClampedArray>,
    palette: Readonly<PaletteType>,
    format?: "rgb565" | "rgb444" | "rgba4444",
  ): Uint8Array;
}
