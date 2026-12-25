import { type CanvasOperation, maximumOperationsPerBatch } from "./shared-stroke";

const retryDelayMilliseconds = 5_000;

interface OperationSaverOptions {
  readonly onStatusChange: (isDelayed: boolean) => void;
  readonly save: <OperationsType extends CanvasOperation[]>(
    operations: Readonly<OperationsType>,
  ) => Promise<boolean>;
}

export class OperationSaver {
  #isSaving = false;
  readonly #options: OperationSaverOptions;
  #queue: CanvasOperation[] = [];

  constructor(options: OperationSaverOptions) {
    this.#options = options;
  }

  add(operation: CanvasOperation) {
    this.#queue.push(operation);
    if (!this.#isSaving) void this.#saveNextBatch();
  }

  async #saveNextBatch(): Promise<void> {
    this.#isSaving = true;
    const batch = this.#queue.slice(0, maximumOperationsPerBatch);
    const isSaved = await this.#trySaving(batch);
    this.#options.onStatusChange(!isSaved);
    if (isSaved) this.#queue = this.#queue.slice(batch.length);
    else await waitBeforeRetrying();
    this.#isSaving = false;
    if (this.#queue.length > 0) await this.#saveNextBatch();
  }

  async #trySaving<BatchType extends CanvasOperation[]>(batch: Readonly<BatchType>) {
    try {
      return await this.#options.save(batch);
    } catch {
      return false;
    }
  }
}

function waitBeforeRetrying() {
  return new Promise<void>(function wait(resolve) {
    setTimeout(resolve, retryDelayMilliseconds);
  });
}
