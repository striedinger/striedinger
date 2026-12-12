"use client";
import type * as React from "react";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { RecorderMessageKey } from "./recorder-messages";

import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { CameraRecorder } from "./camera-recorder";
import { ScreenRecorder } from "./screen-recorder";
import { VoiceRecorder } from "./voice-recorder";

interface RecorderProps {
  readonly messages: ToolMessages<RecorderMessageKey>;
}

const recorderModes = ["screen", "camera", "voice"] as const;

const modeLabelKeys = {
  camera: "Camera",
  screen: "Screen",
  voice: "Voice",
} as const satisfies Record<(typeof recorderModes)[number], RecorderMessageKey>;

export function Recorder({ messages }: RecorderProps): React.JSX.Element {
  const [mode, setMode] = useState<(typeof recorderModes)[number]>("screen");
  return (
    <div className="flex flex-col gap-6">
      <IosSegmentedControl
        className="mx-4"
        label={messages["Recording Mode"]}
        value={mode}
        options={recorderModes.map(function createOption(value) {
          return { label: messages[modeLabelKeys[value]], value };
        })}
        onChange={setMode}
      />
      {mode === "screen" ? <ScreenRecorder messages={messages} /> : null}
      {mode === "camera" ? <CameraRecorder messages={messages} /> : null}
      {mode === "voice" ? <VoiceRecorder messages={messages} /> : null}
    </div>
  );
}
