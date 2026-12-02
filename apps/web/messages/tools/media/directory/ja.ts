import type { TranslationCatalog } from "@workspace/i18n";

import type { messages as englishMessages } from "./en";

export const messages: TranslationCatalog<typeof englishMessages> = {
  "Video Editor": "ビデオエディタ",
  "Trim, caption, watermark, and export videos": "ビデオのトリム、字幕、透かしの追加と書き出し",
  "Video Converter": "ビデオコンバータ",
  "Convert, crop, resize, rotate, mute, speed up, or compress a video":
    "ビデオの変換、切り抜き、サイズ変更、回転、消音、高速化、圧縮",
  "Video Frames": "ビデオのフレーム",
  "Save frames, thumbnail grids, and details from a video":
    "ビデオのフレーム、サムネールのグリッド、詳細を保存",
  "Video to GIF": "ビデオからGIF",
  "Turn a short clip into an animated GIF": "短いクリップをアニメーションGIFに",
  "Audio Editor": "オーディオエディタ",
  "Trim, fade, change volume, speed, pitch, and convert audio":
    "オーディオのトリム、フェード、音量・速度・ピッチの変更と変換",
  "Audio Joiner": "オーディオ結合",
  "Merge audio files with gaps or crossfades":
    "間隔やクロスフェードを入れてオーディオファイルを結合",
  "Audio Inspector": "オーディオインスペクタ",
  "Format, duration, sample rate, tags, and a waveform image":
    "フォーマット、長さ、サンプルレート、タグ、波形画像",
  "Audio Spectrogram": "オーディオスペクトログラム",
  "See frequencies over time and find the dominant pitch":
    "周波数の時間変化を見て、主要なピッチを見つける",
  Recorder: "レコーダー",
  "Record your screen, camera, or microphone, or take photos":
    "画面、カメラ、マイクの録画・録音や写真撮影",
  "Tone Generator": "トーンジェネレータ",
  "Tones, frequency sweeps, binaural beats, and DTMF":
    "トーン、周波数スイープ、バイノーラルビート、DTMF",
  "Noise Generator": "ノイズジェネレータ",
  "White, pink, and brown noise for focus, sleep, or testing":
    "集中、睡眠、テストのためのホワイト、ピンク、ブラウンノイズ",
  Metronome: "メトロノーム",
  "Accurate clicks with accents from 30 to 260 BPM": "30〜260 BPM の正確なクリックとアクセント",
};
