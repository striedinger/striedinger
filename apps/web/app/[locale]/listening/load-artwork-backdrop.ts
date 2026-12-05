import "server-only";
import { cacheLife } from "next/cache";
import sharp from "sharp";

const requestTimeoutMs = 3_000;
const backdropSize = 64;
const backdropBlurSigma = 5;
const backdropSaturation = 2;

/**
 * The cover's colors as a tiny, already blurred and saturated JPEG data URL, for the card to
 * stretch behind the player. Blurring the full-size cover with a CSS filter made the browser
 * repaint a screen-sized blur whenever anything above it moved, such as the app switcher sheet
 * opening; a blurred thumbnail scales up just as smoothly for the price of a texture. Returns
 * null when the cover cannot be downloaded, so the card falls back to its plain gradient.
 */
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
