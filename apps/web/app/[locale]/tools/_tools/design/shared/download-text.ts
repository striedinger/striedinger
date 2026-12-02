import { downloadBlob } from "../../../../../../lib/download-blob";

/** Saves generated text, such as CSS or SVG, as a file. */
export function downloadText(text: string, filename: string, type: string) {
  downloadBlob(new Blob([text], { type }), filename);
}
