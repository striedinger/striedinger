import type { AudioClip } from "../shared/audio-clip";
import type { JoinSettings } from "./join-clips";

import { joinClips } from "./join-clips";

export interface JoinRequest {
  clips: AudioClip[];
  id: number;
  settings: JoinSettings;
}

export type JoinReply = { clip: AudioClip; id: number } | { error: true; id: number };

self.addEventListener("message", function handleRequest(event: MessageEvent<JoinRequest>) {
  const { clips, id, settings } = event.data;
  try {
    const clip = joinClips(clips, settings);
    const reply: JoinReply = { clip, id };
    self.postMessage(
      reply,
      clip.channels.map(function transferBuffer(channel) {
        return channel.buffer;
      }),
    );
  } catch {
    const reply: JoinReply = { error: true, id };
    self.postMessage(reply, []);
  }
});

declare const self: Pick<Worker, "postMessage" | "addEventListener" | "removeEventListener">;
