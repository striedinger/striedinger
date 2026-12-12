import { downloadBlob } from "../../../../../../lib/download-blob";
import { createZip } from "../../../../../../lib/tools/create-zip";

interface OutputFile {
  readonly data: Blob;
  readonly name: string;
}

export async function downloadOutputs(files: readonly OutputFile[], zipName: string) {
  const [first] = files;
  if (!first) return;
  if (files.length === 1) {
    downloadBlob(first.data, first.name);
    return;
  }
  downloadBlob(await createZip(files), zipName);
}
