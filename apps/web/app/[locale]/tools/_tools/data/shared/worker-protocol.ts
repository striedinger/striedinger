export interface WorkerRequestMessage {
  id: number;
  request: string;
}

export type WorkerReplyMessage<Response> =
  | { id: number; ok: true; response: Response }
  | { id: number; ok: false };
