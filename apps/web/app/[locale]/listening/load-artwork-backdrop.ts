import "server-only";
import { cacheLife } from "next/cache";
import sharp from "sharp";

const requestTimeoutMs = 3_000;
const backdropSize = 64;
const backdropBlurSigma = 5;
const backdropSaturation = 2;

export async function loadArtworkBackdrop(artworkUrl: string) {
  try {
    return await createArtworkBackdrop(artworkUrl);
  } catch {
    return null;
  }
}

async function createArtworkBackdrop(artworkUrl: string) {
  "use cache";
  cacheLife("weeks");

  const response = await fetch(artworkUrl, { signal: AbortSignal.timeout(requestTimeoutMs) });
  const contentType = response.headers.get("content-type") ?? "";
  if (!response.ok || !contentType.startsWith("image/")) {
    throw new Error(`The cover could not be downloaded (${response.status}).`);
  }
  const backdrop = await sharp(Buffer.from(await response.arrayBuffer()))
    .resize(backdropSize, backdropSize, { fit: "cover" })
    .blur(backdropBlurSigma)
    .modulate({ saturation: backdropSaturation })
    .jpeg({ quality: 80 })
    .toBuffer();
  return `data:image/jpeg;base64,${backdrop.toString("base64")}`;
}
