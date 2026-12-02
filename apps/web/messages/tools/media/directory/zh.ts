import type { TranslationCatalog } from "@workspace/i18n";

import type { messages as englishMessages } from "./en";

export const messages: TranslationCatalog<typeof englishMessages> = {
  "Video Editor": "视频编辑器",
  "Trim, caption, watermark, and export videos": "剪辑视频、添加字幕和水印并导出",
  "Video Converter": "视频转换器",
  "Convert, crop, resize, rotate, mute, speed up, or compress a video":
    "转换、裁剪、缩放、旋转、静音、加速或压缩视频",
  "Video Frames": "视频帧",
  "Save frames, thumbnail grids, and details from a video": "保存视频的帧、缩略图网格和详细信息",
  "Video to GIF": "视频转 GIF",
  "Turn a short clip into an animated GIF": "将短片转换为 GIF 动图",
  "Audio Editor": "音频编辑器",
  "Trim, fade, change volume, speed, pitch, and convert audio":
    "剪辑音频，添加淡入淡出，并更改音量、速度、音高和格式",
  "Audio Joiner": "音频合并",
  "Merge audio files with gaps or crossfades": "用间隔或交叉淡化合并音频文件",
  "Audio Inspector": "音频检查器",
  "Format, duration, sample rate, tags, and a waveform image": "格式、时长、采样率、标签和波形图片",
  "Audio Spectrogram": "音频频谱图",
  "See frequencies over time and find the dominant pitch": "查看频率随时间的变化并找出主音高",
  Recorder: "录制器",
  "Record your screen, camera, or microphone, or take photos": "录制屏幕、相机或麦克风，或者拍照",
  "Tone Generator": "音调发生器",
  "Tones, frequency sweeps, binaural beats, and DTMF": "单音、扫频、双耳节拍和 DTMF",
  "Noise Generator": "噪声发生器",
  "White, pink, and brown noise for focus, sleep, or testing":
    "白噪声、粉红噪声和棕噪声，用于专注、睡眠或测试",
  Metronome: "节拍器",
  "Accurate clicks with accents from 30 to 260 BPM": "精确的节拍声，带重音，30 到 260 BPM",
};
