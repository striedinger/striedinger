import type { TranslationCatalog } from "@workspace/i18n";

import type { messages as englishMessages } from "./en";

export const messages: TranslationCatalog<typeof englishMessages> = {
  "Social Image Maker": "Créateur d’images sociales",
  "Post images, banners, thumbnails, and Open Graph images for every platform":
    "Images de publication, bannières, miniatures et images Open Graph pour chaque plateforme",
  "Social Image Resizer": "Redimensionneur d’images sociales",
  "Fit a photo to any platform size, or make a profile picture":
    "Adaptez une photo à n’importe quel format ou créez une photo de profil",
  "Character Counter": "Compteur de caractères",
  "Live limits for X, Instagram, LinkedIn, TikTok, YouTube, SEO, and SMS":
    "Limites en direct pour X, Instagram, LinkedIn, TikTok, YouTube, le SEO et les SMS",
  "Caption Formatter": "Formateur de légendes",
  "Line breaks that stick and tidy hashtags":
    "Des sauts de ligne qui tiennent et des hashtags bien rangés",
  "Thread Splitter": "Diviseur de fils",
  "Split long text into numbered posts": "Divisez un long texte en publications numérotées",
  "Open Graph Preview": "Aperçu Open Graph",
  "Preview how links look when shared": "Prévisualisez l’apparence des liens partagés",
};
