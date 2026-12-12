import { downloadBlob } from "../../../../../../lib/download-blob";

export function downloadText(text: string, filename: string, type: string) {
  downloadBlob(new Blob([text], { type }), filename);
}
