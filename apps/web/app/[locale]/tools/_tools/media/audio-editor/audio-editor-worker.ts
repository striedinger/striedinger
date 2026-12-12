import type { AudioClip } from "../shared/audio-clip";
import type { AudioOperation, FrameRange } from "./audio-operations";

import { applyAudioOperation } from "./audio-operations";

export interface AudioEditRequest {
  readonly clip: AudioClip;
  readonly id: number;
  readonly operation: AudioOperation;
  readonly range: FrameRange;
}

export type AudioEditReply =
  | { readonly clip: AudioClip; readonly id: number }
  | { readonly error: true; readonly id: number };

self.addEventListener("message", function handleRequest<
  EventType extends { readonly data: AudioEditRequest },
>(event: Readonly<EventType>) {
  const { clip, id, operation, range } = event.data;
  try {
    const result = applyAudioOperation(clip, operation, range);
    const reply: AudioEditReply = { clip: result, id };
    self.postMessage(
      reply,
      result.channels.map(function transferBuffer<ChannelType extends Float32Array>(
        channel: Readonly<ChannelType>,
      ) {
        return channel.buffer;
      }),
    );
  } catch {
    const reply: AudioEditReply = { error: true, id };
    self.postMessage(reply, []);
  }
});

declare const self: Pick<Worker, "postMessage" | "addEventListener" | "removeEventListener">;
