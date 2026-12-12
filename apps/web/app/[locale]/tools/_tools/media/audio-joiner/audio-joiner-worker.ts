import type { AudioClip } from "../shared/audio-clip";
import type { JoinSettings } from "./join-clips";

import { joinClips } from "./join-clips";

export interface JoinRequest {
  readonly clips: readonly AudioClip[];
  readonly id: number;
  readonly settings: JoinSettings;
}

export type JoinReply =
  | { readonly clip: AudioClip; readonly id: number }
  | { readonly error: true; readonly id: number };

self.addEventListener("message", function handleRequest<
  EventType extends { readonly data: JoinRequest },
>(event: Readonly<EventType>) {
  const { clips, id, settings } = event.data;
  try {
    const clip = joinClips(clips, settings);
    const reply: JoinReply = { clip, id };
    self.postMessage(
      reply,
      clip.channels.map(function transferBuffer<ChannelType extends Float32Array>(
        channel: Readonly<ChannelType>,
      ) {
        return channel.buffer;
      }),
    );
  } catch {
    const reply: JoinReply = { error: true, id };
    self.postMessage(reply, []);
  }
});

declare const self: Pick<Worker, "postMessage" | "addEventListener" | "removeEventListener">;
