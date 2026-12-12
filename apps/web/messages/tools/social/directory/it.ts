import type { TranslationCatalog } from "@workspace/i18n";

import type { messages as englishMessages } from "./en";

export const messages: TranslationCatalog<typeof englishMessages> = {
  "Social Image Maker": "Creatore di immagini social",
  "Post images, banners, thumbnails, and Open Graph images for every platform":
    "Immagini per post, banner, miniature e immagini Open Graph per ogni piattaforma",
  "Social Image Resizer": "Ridimensionatore di immagini social",
  "Fit a photo to any platform size, or make a profile picture":
    "Adatta una foto a qualsiasi formato o crea un’immagine del profilo",
  "Character Counter": "Contatore di caratteri",
  "Live limits for X, Instagram, LinkedIn, TikTok, YouTube, SEO, and SMS":
    "Limiti in tempo reale per X, Instagram, LinkedIn, TikTok, YouTube, SEO e SMS",
  "Caption Formatter": "Formattatore di didascalie",
  "Line breaks that stick and tidy hashtags":
    "Interruzioni di riga che restano e hashtag in ordine",
  "Thread Splitter": "Divisore di thread",
  "Split long text into numbered posts": "Dividi testi lunghi in post numerati",
  "Open Graph Preview": "Anteprima Open Graph",
  "Preview how links look when shared": "Guarda come appaiono i link quando vengono condivisi",
};
