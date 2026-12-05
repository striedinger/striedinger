import type { QpdfRunner } from "qpdf-run";

const qpdfAssetRoot = "/vendor/qpdf-run/0.2.1";

let qpdfRunnerPromise: Promise<QpdfRunner> | undefined;

/** Thrown when qpdf rejects the password it was given, or needs one that was not given. */
export class PdfPasswordError extends Error {
  override name = "PdfPasswordError";
}

/**
 * Runs qpdf (WebAssembly, in a worker) on one PDF with the self-hosted assets the PDF
 * Optimizer uses, and returns the output document's bytes.
 */
export async function runQpdf(input: Uint8Array, qpdfArguments: readonly string[]) {
  const runner = await getQpdfRunner();
  try {
    return await runner.runOne({
      input,
      inputName: "input.pdf",
      outputName: "output.pdf",
      args: [...qpdfArguments, "input.pdf", "output.pdf"],
    });
  } catch (cause) {
    const error = cause as Partial<Error> & { stderr?: string[] };
    const detail = error.stderr?.find(function findUsefulError(line) {
      return line.trim().length > 0;
    });
    const message = detail ?? error.message ?? "The PDF could not be processed.";
    if (/invalid password/i.test(message)) throw new PdfPasswordError(message, { cause });
    throw new Error(message, { cause });
  }
}

async function getQpdfRunner() {
  const { createQpdfRunner } = await import("qpdf-run");
  const assetRootUrl = new URL(`${qpdfAssetRoot}/`, globalThis.location.origin);
  qpdfRunnerPromise ??= createQpdfRunner({
    qpdfJsUrl: new URL("qpdf.js", assetRootUrl).href,
    timeoutMs: 120_000,
    wasmUrl: new URL("qpdf.wasm", assetRootUrl).href,
    workerUrl: new URL("worker.js", assetRootUrl).href,
  });
  return qpdfRunnerPromise.catch(function resetFailedRunner(error: unknown) {
    qpdfRunnerPromise = undefined;
    throw error;
  });
}
