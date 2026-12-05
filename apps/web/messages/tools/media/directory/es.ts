import type { TranslationCatalog } from "@workspace/i18n";

import type { messages as englishMessages } from "./en";

export const messages: TranslationCatalog<typeof englishMessages> = {
  "Video Editor": "Editor de vídeo",
  "Trim, caption, watermark, and export videos":
    "Recorta, subtitula, añade marcas de agua y exporta vídeos",
  "Video Converter": "Conversor de vídeo",
  "Convert, crop, resize, rotate, mute, speed up, or compress a video":
    "Convierte, recorta, redimensiona, gira, silencia, acelera o comprime un vídeo",
  "Video Frames": "Fotogramas de vídeo",
  "Save frames, thumbnail grids, and details from a video":
    "Guarda fotogramas, cuadrículas de miniaturas y detalles de un vídeo",
  "Video to GIF": "Vídeo a GIF",
  "Turn a short clip into an animated GIF": "Convierte un clip corto en un GIF animado",
  "Audio Editor": "Editor de audio",
  "Trim, fade, change volume, speed, pitch, and convert audio":
    "Recorta, aplica fundidos y cambia el volumen, la velocidad, el tono y el formato del audio",
  "Audio Joiner": "Unir audio",
  "Merge audio files with gaps or crossfades":
    "Une archivos de audio con pausas o fundidos cruzados",
  "Audio Inspector": "Inspector de audio",
  "Format, duration, sample rate, tags, and a waveform image":
    "Formato, duración, frecuencia de muestreo, etiquetas y una imagen de la forma de onda",
  "Audio Spectrogram": "Espectrograma de audio",
  "See frequencies over time and find the dominant pitch":
    "Mira las frecuencias a lo largo del tiempo y encuentra el tono dominante",
  Recorder: "Grabadora",
  "Record your screen, camera, or microphone, or take photos":
    "Graba tu pantalla, cámara o micrófono, o haz fotos",
  "Tone Generator": "Generador de tonos",
  "Tones, frequency sweeps, binaural beats, and DTMF":
    "Tonos, barridos de frecuencia, pulsos binaurales y DTMF",
  "Noise Generator": "Generador de ruido",
  "White, pink, and brown noise for focus, sleep, or testing":
    "Ruido blanco, rosa y marrón para concentrarte, dormir o hacer pruebas",
  Metronome: "Metrónomo",
  "Accurate clicks with accents from 30 to 260 BPM": "Clics precisos con acentos de 30 a 260 BPM",
};
