export interface EncodingWorkerRequest<Request> {
  id: number;
  request: Request;
}

export type EncodingWorkerReply<Response> =
  | { id: number; ok: true; response: Response }
  | { id: number; ok: false };
