import type { TranslationCatalog } from "@workspace/i18n";

import type { messages as englishMessages } from "./en";

export const messages: TranslationCatalog<typeof englishMessages> = {
  "Color Picker": "カラーピッカー",
  "Pick, convert, and randomize HEX, RGB, HSL, HSV, and OKLCH colors":
    "HEX、RGB、HSL、HSV、OKLCHの色を選択、変換、ランダム生成",
  "Contrast Checker": "コントラストチェッカー",
  "WCAG contrast ratio for text and interface colors": "テキストとUIの色のWCAGコントラスト比",
  "Gradient Generator": "グラデーション生成",
  "Linear, radial, and conic CSS gradients": "線形、放射、円錐のCSSグラデーション",
  "Palette Generator": "パレット生成",
  "Harmonies, shades, tints, and full color scales":
    "ハーモニー、シェード、ティント、完全なカラースケール",
  "Shadow Generator": "シャドウ生成",
  "Layered box shadows and text shadows as CSS": "重ねたボックスシャドウとテキストシャドウをCSSで",
  "Border Radius": "角丸",
  "Per-corner border radius and organic blob shapes": "角ごとの角丸と有機的なブロブ形状",
  "Type Scale": "タイプスケール",
  "Modular and golden-ratio type scales as CSS": "モジュラーと黄金比のタイプスケールをCSSで",
  "Font Pairing": "フォントの組み合わせ",
  "Try heading and body font combinations": "見出しと本文のフォントの組み合わせを試す",
  "Font Inspector": "フォントインスペクター",
  "Preview local font files and inspect their glyphs and metadata":
    "ローカルのフォントファイルをプレビューし、グリフとメタデータを調べる",
  "CSS Unit Converter": "CSS単位コンバーター",
  "px, rem, em, viewport units, and grid snapping":
    "px、rem、em、ビューポート単位、グリッドへのスナップ",
  "Fluid Size Generator": "可変サイズ生成",
  "Font sizes and spacing that scale with the viewport as clamp()":
    "ビューポートに合わせて変化するフォントサイズと余白をclamp()で",
  "CSS Style Generator": "CSSスタイル生成",
  "Glass, soft UI, neo-brutalist surfaces, and buttons":
    "ガラス、ソフトUI、ネオブルータリズムの面とボタン",
  "Aspect Ratio Calculator": "アスペクト比計算機",
  "Calculate and scale dimensions, megapixels, and pixel density":
    "寸法の計算と拡大・縮小、メガピクセル、ピクセル密度",
  "DPI Calculator": "DPI計算機",
  "Convert pixels to print sizes and find the pixels a print needs":
    "ピクセルを印刷サイズに変換し、印刷に必要なピクセル数を求める",
};
