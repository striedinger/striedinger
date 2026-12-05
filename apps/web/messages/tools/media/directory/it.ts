import type { TranslationCatalog } from "@workspace/i18n";

import type { messages as englishMessages } from "./en";

export const messages: TranslationCatalog<typeof englishMessages> = {
  "Video Editor": "Editor video",
  "Trim, caption, watermark, and export videos":
    "Taglia, sottotitola, aggiungi filigrane ed esporta video",
  "Video Converter": "Convertitore video",
  "Convert, crop, resize, rotate, mute, speed up, or compress a video":
    "Converti, ritaglia, ridimensiona, ruota, togli l’audio, accelera o comprimi un video",
  "Video Frames": "Fotogrammi video",
  "Save frames, thumbnail grids, and details from a video":
    "Salva fotogrammi, griglie di miniature e dettagli di un video",
  "Video to GIF": "Da video a GIF",
  "Turn a short clip into an animated GIF": "Trasforma una breve clip in una GIF animata",
  "Audio Editor": "Editor audio",
  "Trim, fade, change volume, speed, pitch, and convert audio":
    "Taglia, applica dissolvenze e cambia volume, velocità, intonazione e formato dell’audio",
  "Audio Joiner": "Unisci audio",
  "Merge audio files with gaps or crossfades":
    "Unisci file audio con pause o dissolvenze incrociate",
  "Audio Inspector": "Analizzatore audio",
  "Format, duration, sample rate, tags, and a waveform image":
    "Formato, durata, frequenza di campionamento, tag e un’immagine della forma d’onda",
  "Audio Spectrogram": "Spettrogramma audio",
  "See frequencies over time and find the dominant pitch":
    "Guarda le frequenze nel tempo e trova l’intonazione dominante",
  Recorder: "Registratore",
  "Record your screen, camera, or microphone, or take photos":
    "Registra schermo, fotocamera o microfono, o scatta foto",
  "Tone Generator": "Generatore di toni",
  "Tones, frequency sweeps, binaural beats, and DTMF":
    "Toni, sweep di frequenza, battimenti binaurali e DTMF",
  "Noise Generator": "Generatore di rumore",
  "White, pink, and brown noise for focus, sleep, or testing":
    "Rumore bianco, rosa e marrone per concentrarsi, dormire o fare test",
  Metronome: "Metronomo",
  "Accurate clicks with accents from 30 to 260 BPM": "Clic precisi con accenti da 30 a 260 BPM",
};
