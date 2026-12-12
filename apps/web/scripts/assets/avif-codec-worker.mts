import createAvifEncoder from "@jsquash/avif/codec/enc/avif_enc.js";
import { defaultOptions } from "@jsquash/avif/meta.js";
import { initEmscriptenModule } from "@jsquash/avif/utils.js";

interface EncodeMessage {
  readonly data: ArrayBuffer;
  readonly width: number;
  readonly height: number;
  readonly id: number;
  readonly options: Partial<typeof defaultOptions>;
}
declare const self: Pick<Worker, "postMessage" | "addEventListener">;
let encoderPromise: ReturnType<typeof createAvifEncoder> | undefined;

self.addEventListener("message", function receiveMessage(event: { readonly data: EncodeMessage }) {
  void encodeMessage(event.data);
});

async function encodeMessage(message: EncodeMessage) {
  const { data, height, id, options, width } = message;
  try {
    const normalizedOptions = { ...defaultOptions, ...options };
    if (normalizedOptions.bitDepth !== 8) throw new Error("Only 8-bit AVIF input is supported.");
    if (normalizedOptions.lossless) {
      normalizedOptions.quality = 100;
      normalizedOptions.qualityAlpha = -1;
      normalizedOptions.subsample = 3;
    }

    encoderPromise ??= initEmscriptenModule(createAvifEncoder);
    const encoder = await encoderPromise;
    const output = encoder.encode(new Uint8Array(data), width, height, normalizedOptions);
    if (output === null) throw new Error("AVIF encoding failed.");
    const buffer = output.slice().buffer;
    self.postMessage({ buffer, id }, [buffer]);
  } catch (error) {
    self.postMessage(
      {
        error: error instanceof Error ? error.message : "AVIF encoding failed.",
        id,
      },
      [],
    );
  }
}
