import type { TranslationCatalog } from "@workspace/i18n";

import type { messages as englishMessages } from "./en";

export const messages: TranslationCatalog<typeof englishMessages> = {
  "Video Editor": "Éditeur vidéo",
  "Trim, caption, watermark, and export videos":
    "Découpez, sous-titrez, filigranez et exportez des vidéos",
  "Video Converter": "Convertisseur vidéo",
  "Convert, crop, resize, rotate, mute, speed up, or compress a video":
    "Convertissez, recadrez, redimensionnez, faites pivoter, coupez le son, accélérez ou compressez une vidéo",
  "Video Frames": "Images de vidéo",
  "Save frames, thumbnail grids, and details from a video":
    "Enregistrez des images, des grilles de vignettes et les détails d’une vidéo",
  "Video to GIF": "Vidéo en GIF",
  "Turn a short clip into an animated GIF": "Transformez un court extrait en GIF animé",
  "Audio Editor": "Éditeur audio",
  "Trim, fade, change volume, speed, pitch, and convert audio":
    "Découpez, ajoutez des fondus et changez le volume, la vitesse, la hauteur et le format d’un audio",
  "Audio Joiner": "Assembleur audio",
  "Merge audio files with gaps or crossfades":
    "Assemblez des fichiers audio avec des blancs ou des fondus enchaînés",
  "Audio Inspector": "Inspecteur audio",
  "Format, duration, sample rate, tags, and a waveform image":
    "Format, durée, fréquence d’échantillonnage, tags et image de forme d’onde",
  "Audio Spectrogram": "Spectrogramme audio",
  "See frequencies over time and find the dominant pitch":
    "Voyez les fréquences dans le temps et trouvez la hauteur dominante",
  Recorder: "Enregistreur",
  "Record your screen, camera, or microphone, or take photos":
    "Enregistrez votre écran, votre caméra ou votre micro, ou prenez des photos",
  "Tone Generator": "Générateur de sons",
  "Tones, frequency sweeps, binaural beats, and DTMF":
    "Sons purs, balayages de fréquence, battements binauraux et DTMF",
  "Noise Generator": "Générateur de bruit",
  "White, pink, and brown noise for focus, sleep, or testing":
    "Bruit blanc, rose et brun pour se concentrer, dormir ou faire des tests",
  Metronome: "Métronome",
  "Accurate clicks with accents from 30 to 260 BPM":
    "Des clics précis avec accents, de 30 à 260 BPM",
};
