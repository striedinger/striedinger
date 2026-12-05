import { canvasToBlob } from "../../../../../../lib/tools/images";

/** Captures the video's current frame at full resolution as a JPEG, mirrored when asked. */
export function capturePhoto(video: HTMLVideoElement, mirror: boolean) {
  const canvas = document.createElement("canvas");
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("The canvas is unavailable.");
  if (mirror) {
    context.translate(canvas.width, 0);
    context.scale(-1, 1);
  }
  context.drawImage(video, 0, 0, canvas.width, canvas.height);
  return canvasToBlob(canvas, "image/jpeg", 0.92);
}
