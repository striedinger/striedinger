/** A request to a tool's worker, serialized as JSON so equal requests compare as equal strings. */
export interface WorkerRequestMessage {
  id: number;
  request: string;
}

export type WorkerReplyMessage<Response> =
  | { id: number; ok: true; response: Response }
  | { id: number; ok: false };
