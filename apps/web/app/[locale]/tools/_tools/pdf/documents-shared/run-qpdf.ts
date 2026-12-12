import type { QpdfRunner } from "qpdf-run";

const qpdfAssetRoot = "/vendor/qpdf-run/0.2.1";

let qpdfRunnerPromise: Promise<QpdfRunner> | undefined;

export class PdfPasswordError extends Error {
  override name = "PdfPasswordError";
}

export async function runQpdf(input: Readonly<Uint8Array>, qpdfArguments: readonly string[]) {
  const runner = await getQpdfRunner();
  try {
    return await runner.runOne({
      input,
      inputName: "input.pdf",
      outputName: "output.pdf",
      args: [...qpdfArguments, "input.pdf", "output.pdf"],
    });
  } catch (cause) {
    const error = cause instanceof Error ? cause : new Error("The PDF could not be processed.");
    const stderr: unknown[] =
      typeof cause === "object" &&
      cause !== null &&
      "stderr" in cause &&
      Array.isArray(cause.stderr)
        ? cause.stderr
        : [];
    const detail = stderr.find(function findUsefulError(line): line is string {
      return typeof line === "string" && line.trim().length > 0;
    });
    const message = detail ?? error.message;
    if (/invalid password/iu.test(message)) throw new PdfPasswordError(message, { cause });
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
