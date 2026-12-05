import type { TranslationCatalog } from "@workspace/i18n";

import type { messages as englishMessages } from "./en";

export const messages: TranslationCatalog<typeof englishMessages> = {
  "Date Calculator": "日期计算器",
  "Differences, business days, adding days, ages, and week numbers":
    "日期差、工作日、加减天数、年龄和周数",
  "Time Calculator": "时间计算器",
  "Add and subtract times and durations, and convert to ISO 8601":
    "加减时间和时长，并转换为 ISO 8601",
  "World Clock": "世界时钟",
  "Current time across cities and compare a moment between zones":
    "查看各城市当前时间，并在不同时区间比较同一时刻",
  Timers: "计时工具",
  "Stopwatch, timer, Pomodoro, and countdowns to a date": "秒表、计时器、番茄钟和倒数日",
  "QR Code Generator": "二维码生成器",
  "QR codes for links, Wi-Fi, contacts, events, and more as PNG or SVG":
    "为链接、Wi-Fi、联系人、日程等生成 PNG 或 SVG 二维码",
  "QR Code Scanner": "二维码扫描器",
  "Read QR codes from images, screenshots, or your camera": "从图像、截图或相机读取二维码",
  "Barcode Generator": "条形码生成器",
  "Code 128, Code 39, EAN, UPC-A, and ITF-14 barcodes, one at a time or in batches":
    "逐个或批量生成 Code 128、Code 39、EAN、UPC-A 和 ITF-14 条形码",
  Randomizer: "随机工具",
  "Random numbers, dice, coin flips, and fair picks from a list":
    "随机数、掷骰子、抛硬币，以及从列表中公平抽选",
  "Nearby Chat": "附近聊天",
  "Chat with people on the same network": "与同一网络中的人聊天",
};
