import type { TranslationCatalog } from "@workspace/i18n";

import type { messages as englishMessages } from "./en";

export const messages: TranslationCatalog<typeof englishMessages> = {
  "Date Calculator": "日付計算",
  "Differences, business days, adding days, ages, and week numbers":
    "日数の差、営業日、日付の加算、年齢、週番号",
  "Time Calculator": "時間計算",
  "Add and subtract times and durations, and convert to ISO 8601":
    "時刻や時間の足し算・引き算と ISO 8601 への変換",
  "World Clock": "世界時計",
  "Current time across cities and compare a moment between zones":
    "各都市の現在時刻と、タイムゾーン間での時刻の比較",
  Timers: "タイマー",
  "Stopwatch, timer, Pomodoro, and countdowns to a date":
    "ストップウォッチ、タイマー、ポモドーロ、日付までのカウントダウン",
  "QR Code Generator": "QR コード作成",
  "QR codes for links, Wi-Fi, contacts, events, and more as PNG or SVG":
    "リンク、Wi-Fi、連絡先、イベントなどの QR コードを PNG や SVG で作成",
  "QR Code Scanner": "QR コード読み取り",
  "Read QR codes from images, screenshots, or your camera":
    "画像、スクリーンショット、カメラから QR コードを読み取り",
  "Barcode Generator": "バーコード作成",
  "Code 128, Code 39, EAN, UPC-A, and ITF-14 barcodes, one at a time or in batches":
    "Code 128、Code 39、EAN、UPC-A、ITF-14 のバーコードを 1 つずつ、または一括で作成",
  Randomizer: "ランダマイザー",
  "Random numbers, dice, coin flips, and fair picks from a list":
    "乱数、サイコロ、コイントス、リストからの公平な抽選",
  "Nearby Chat": "近くのチャット",
  "Chat with people on the same network": "同じネットワークにいる人とチャット",
};
