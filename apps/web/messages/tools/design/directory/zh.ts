import type { TranslationCatalog } from "@workspace/i18n";

import type { messages as englishMessages } from "./en";

export const messages: TranslationCatalog<typeof englishMessages> = {
  "Color Picker": "取色器",
  "Pick, convert, and randomize HEX, RGB, HSL, HSV, and OKLCH colors":
    "选取、转换并随机生成 HEX、RGB、HSL、HSV 和 OKLCH 颜色",
  "Contrast Checker": "对比度检查器",
  "WCAG contrast ratio for text and interface colors": "文本和界面颜色的 WCAG 对比度",
  "Gradient Generator": "渐变生成器",
  "Linear, radial, and conic CSS gradients": "线性、径向和锥形 CSS 渐变",
  "Palette Generator": "调色板生成器",
  "Harmonies, shades, tints, and full color scales": "配色方案、深浅色调和完整色阶",
  "Shadow Generator": "阴影生成器",
  "Layered box shadows and text shadows as CSS": "多层盒子阴影和文字阴影，输出为 CSS",
  "Border Radius": "圆角",
  "Per-corner border radius and organic blob shapes": "逐角设置圆角，以及有机 Blob 形状",
  "Type Scale": "字号阶梯",
  "Modular and golden-ratio type scales as CSS": "模块化与黄金比例字号阶梯，输出为 CSS",
  "Font Pairing": "字体搭配",
  "Try heading and body font combinations": "尝试标题与正文的字体组合",
  "Font Inspector": "字体检查器",
  "Preview local font files and inspect their glyphs and metadata":
    "预览本地字体文件，并检查其字形和元数据",
  "CSS Unit Converter": "CSS 单位换算",
  "px, rem, em, viewport units, and grid snapping": "px、rem、em、视口单位和网格对齐",
  "Fluid Size Generator": "流式尺寸生成器",
  "Font sizes and spacing that scale with the viewport as clamp()":
    "随视口缩放的字号和间距，输出为 clamp()",
  "CSS Style Generator": "CSS 样式生成器",
  "Glass, soft UI, neo-brutalist surfaces, and buttons": "玻璃、Soft UI、新野兽派表面和按钮",
  "Aspect Ratio Calculator": "宽高比计算器",
  "Calculate and scale dimensions, megapixels, and pixel density":
    "计算和缩放尺寸、百万像素和像素密度",
  "DPI Calculator": "DPI 计算器",
  "Convert pixels to print sizes and find the pixels a print needs":
    "将像素换算为打印尺寸，并算出打印所需的像素",
};
