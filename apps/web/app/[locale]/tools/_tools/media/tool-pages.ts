import type { ToolPageLoaders } from "../tool-page-types";

export const mediaToolPages: ToolPageLoaders = {
  "audio-editor": function loadAudioEditor() {
    return import("./audio-editor/audio-editor-page");
  },
  "audio-joiner": function loadAudioJoiner() {
    return import("./audio-joiner/audio-joiner-page");
  },
  "tone-generator": function loadToneGenerator() {
    return import("./tone-generator/tone-generator-page");
  },
  "noise-generator": function loadNoiseGenerator() {
    return import("./noise-generator/noise-generator-page");
  },
  metronome: function loadMetronome() {
    return import("./metronome/metronome-page");
  },
  "audio-spectrogram": function loadAudioSpectrogram() {
    return import("./audio-spectrogram/audio-spectrogram-page");
  },
  "audio-inspector": function loadAudioInspector() {
    return import("./audio-inspector/audio-inspector-page");
  },
  recorder: function loadRecorder() {
    return import("./recorder/recorder-page");
  },
  "video-converter": function loadVideoConverter() {
    return import("./video-converter/video-converter-page");
  },
  "video-frames": function loadVideoFrames() {
    return import("./video-frames/video-frames-page");
  },
  "video-to-gif": function loadVideoToGif() {
    return import("./video-to-gif/video-to-gif-page");
  },
};
