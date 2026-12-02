import type { TranslationCatalog } from "@workspace/i18n";

import type { messages as englishMessages } from "./en";

export const messages: TranslationCatalog<typeof englishMessages> = {
  "Video Editor": "Videoeditor",
  "Trim, caption, watermark, and export videos":
    "Videos kürzen, untertiteln, mit Wasserzeichen versehen und exportieren",
  "Video Converter": "Videokonverter",
  "Convert, crop, resize, rotate, mute, speed up, or compress a video":
    "Ein Video konvertieren, zuschneiden, skalieren, drehen, stummschalten, beschleunigen oder komprimieren",
  "Video Frames": "Videobilder",
  "Save frames, thumbnail grids, and details from a video":
    "Einzelbilder, Miniaturraster und Details aus einem Video sichern",
  "Video to GIF": "Video zu GIF",
  "Turn a short clip into an animated GIF": "Einen kurzen Clip in ein animiertes GIF verwandeln",
  "Audio Editor": "Audioeditor",
  "Trim, fade, change volume, speed, pitch, and convert audio":
    "Audio kürzen, ein- und ausblenden und Lautstärke, Geschwindigkeit, Tonhöhe und Format ändern",
  "Audio Joiner": "Audio zusammenfügen",
  "Merge audio files with gaps or crossfades":
    "Audiodateien mit Pausen oder Überblendungen zusammenfügen",
  "Audio Inspector": "Audio-Inspektor",
  "Format, duration, sample rate, tags, and a waveform image":
    "Format, Dauer, Abtastrate, Tags und ein Wellenformbild",
  "Audio Spectrogram": "Audio-Spektrogramm",
  "See frequencies over time and find the dominant pitch":
    "Frequenzen im Zeitverlauf sehen und die dominante Tonhöhe finden",
  Recorder: "Rekorder",
  "Record your screen, camera, or microphone, or take photos":
    "Bildschirm, Kamera oder Mikrofon aufnehmen oder Fotos machen",
  "Tone Generator": "Tongenerator",
  "Tones, frequency sweeps, binaural beats, and DTMF":
    "Töne, Frequenz-Sweeps, binaurale Beats und DTMF",
  "Noise Generator": "Rauschgenerator",
  "White, pink, and brown noise for focus, sleep, or testing":
    "Weißes, rosa und braunes Rauschen zum Konzentrieren, Schlafen oder Testen",
  Metronome: "Metronom",
  "Accurate clicks with accents from 30 to 260 BPM":
    "Präzise Klicks mit Betonungen von 30 bis 260 BPM",
};
