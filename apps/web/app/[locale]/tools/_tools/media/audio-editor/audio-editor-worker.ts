import type { AudioClip } from "../shared/audio-clip";
import type { AudioOperation, FrameRange } from "./audio-operations";

import { applyAudioOperation } from "./audio-operations";

export interface AudioEditRequest {
  clip: AudioClip;
  id: number;
  operation: AudioOperation;
  range: FrameRange;
}

export type AudioEditReply = { clip: AudioClip; id: number } | { error: true; id: number };

self.addEventListener("message", function handleRequest(event: MessageEvent<AudioEditRequest>) {
  const { clip, id, operation, range } = event.data;
  try {
    const result = applyAudioOperation(clip, operation, range);
    const reply: AudioEditReply = { clip: result, id };
    self.postMessage(
      reply,
      result.channels.map(function transferBuffer(channel) {
        return channel.buffer;
      }),
    );
  } catch {
    const reply: AudioEditReply = { error: true, id };
    self.postMessage(reply, []);
  }
});

declare const self: Pick<Worker, "postMessage" | "addEventListener" | "removeEventListener">;
