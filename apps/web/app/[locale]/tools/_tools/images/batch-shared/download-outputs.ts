import { downloadBlob } from "../../../../../../lib/download-blob";
import { createZip } from "../../../../../../lib/tools/create-zip";

interface OutputFile {
  data: Blob;
  name: string;
}

/** Saves one file directly, or several bundled in a ZIP archive. */
export async function downloadOutputs(files: readonly OutputFile[], zipName: string) {
  const [first] = files;
  if (!first) return;
  if (files.length === 1) {
    downloadBlob(first.data, first.name);
    return;
  }
  downloadBlob(await createZip(files), zipName);
}
