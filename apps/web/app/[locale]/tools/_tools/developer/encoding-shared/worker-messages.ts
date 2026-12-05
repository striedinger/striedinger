/** A request to a tool's worker; `id` pairs it with its reply. */
export interface EncodingWorkerRequest<Request> {
  id: number;
  request: Request;
}

export type EncodingWorkerReply<Response> =
  | { id: number; ok: true; response: Response }
  | { id: number; ok: false };
