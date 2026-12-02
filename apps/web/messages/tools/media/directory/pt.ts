import type { TranslationCatalog } from "@workspace/i18n";

import type { messages as englishMessages } from "./en";

export const messages: TranslationCatalog<typeof englishMessages> = {
  "Video Editor": "Editor de vídeo",
  "Trim, caption, watermark, and export videos":
    "Corte, legende, aplique marca-d’água e exporte vídeos",
  "Video Converter": "Conversor de vídeo",
  "Convert, crop, resize, rotate, mute, speed up, or compress a video":
    "Converta, recorte, redimensione, gire, tire o som, acelere ou comprima um vídeo",
  "Video Frames": "Quadros de vídeo",
  "Save frames, thumbnail grids, and details from a video":
    "Salve quadros, grades de miniaturas e detalhes de um vídeo",
  "Video to GIF": "Vídeo para GIF",
  "Turn a short clip into an animated GIF": "Transforme um clipe curto em um GIF animado",
  "Audio Editor": "Editor de áudio",
  "Trim, fade, change volume, speed, pitch, and convert audio":
    "Corte, aplique fades e mude volume, velocidade, tom e formato do áudio",
  "Audio Joiner": "Juntar áudio",
  "Merge audio files with gaps or crossfades": "Junte arquivos de áudio com pausas ou crossfades",
  "Audio Inspector": "Inspetor de áudio",
  "Format, duration, sample rate, tags, and a waveform image":
    "Formato, duração, taxa de amostragem, tags e uma imagem da forma de onda",
  "Audio Spectrogram": "Espectrograma de áudio",
  "See frequencies over time and find the dominant pitch":
    "Veja as frequências ao longo do tempo e encontre o tom dominante",
  Recorder: "Gravador",
  "Record your screen, camera, or microphone, or take photos":
    "Grave sua tela, câmera ou microfone, ou tire fotos",
  "Tone Generator": "Gerador de tons",
  "Tones, frequency sweeps, binaural beats, and DTMF":
    "Tons, varreduras de frequência, batimentos binaurais e DTMF",
  "Noise Generator": "Gerador de ruído",
  "White, pink, and brown noise for focus, sleep, or testing":
    "Ruído branco, rosa e marrom para foco, sono ou testes",
  Metronome: "Metrônomo",
  "Accurate clicks with accents from 30 to 260 BPM": "Cliques precisos com acentos de 30 a 260 BPM",
};
