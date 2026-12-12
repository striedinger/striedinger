import type { TranslationCatalog } from "@workspace/i18n";

import type { messages as englishMessages } from "./en";

export const messages: TranslationCatalog<typeof englishMessages> = {
  "Social Image Maker": "Criador de imagens sociais",
  "Post images, banners, thumbnails, and Open Graph images for every platform":
    "Imagens de posts, banners, miniaturas e imagens Open Graph para todas as plataformas",
  "Social Image Resizer": "Redimensionador de imagens sociais",
  "Fit a photo to any platform size, or make a profile picture":
    "Ajuste uma foto a qualquer tamanho de plataforma ou crie uma foto de perfil",
  "Character Counter": "Contador de caracteres",
  "Live limits for X, Instagram, LinkedIn, TikTok, YouTube, SEO, and SMS":
    "Limites em tempo real para X, Instagram, LinkedIn, TikTok, YouTube, SEO e SMS",
  "Caption Formatter": "Formatador de legendas",
  "Line breaks that stick and tidy hashtags":
    "Quebras de linha que permanecem e hashtags organizadas",
  "Thread Splitter": "Divisor de threads",
  "Split long text into numbered posts": "Divida textos longos em publicações numeradas",
  "Open Graph Preview": "Prévia de Open Graph",
  "Preview how links look when shared": "Veja como os links aparecem ao serem compartilhados",
};
