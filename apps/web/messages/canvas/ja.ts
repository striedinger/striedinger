import type { TranslationCatalog } from "@workspace/i18n";

import type { messages as englishMessages } from "./en";

export const messages: TranslationCatalog<typeof englishMessages> = {
  "Shared Drawing Canvas": "みんなのお絵かきキャンバス",
  "Draw with everyone else on one shared canvas and watch their pens move live.":
    "ひとつのキャンバスにみんなで描いて、ほかの人のペンの動きをリアルタイムで見られます。",
  "Shared drawing area": "共有の描画エリア",
  "The saved drawing could not be loaded.": "保存された絵を読み込めませんでした。",
  "Other people here: {count}": "ここにいるほかの人: {count}",
  "Not saved yet. Trying again…": "まだ保存されていません。再試行中…",
  Canvas: "キャンバス",
  Size: "サイズ",
  You: "あなた",
};
