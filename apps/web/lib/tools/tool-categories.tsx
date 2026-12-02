import type { ReactNode } from "react";

import { CalculatorIcon } from "@workspace/icons/calculator-icon";
import { CodeIcon } from "@workspace/icons/code-icon";
import { DocIcon } from "@workspace/icons/doc-icon";
import { FilmIcon } from "@workspace/icons/film-icon";
import { FolderIcon } from "@workspace/icons/folder-icon";
import { LockIcon } from "@workspace/icons/lock-icon";
import { PaletteIcon } from "@workspace/icons/palette-icon";
import { PhotoIcon } from "@workspace/icons/photo-icon";
import { ShareIcon } from "@workspace/icons/share-icon";
import { TableIcon } from "@workspace/icons/table-icon";
import { TextFormatIcon } from "@workspace/icons/text-format-icon";
import { WrenchIcon } from "@workspace/icons/wrench-icon";

import type { ToolCategoryId } from "./tool-catalog-types";

interface ToolCategoryAppearance {
  /** The icon tile's background. */
  background: string;
  icon: ReactNode;
  /** Sets `--ios-tint` on the frame of every tool in the category. */
  tint: string;
}

export const toolCategoryAppearances: Readonly<Record<ToolCategoryId, ToolCategoryAppearance>> = {
  images: {
    background: "bg-[#ff2d55]",
    icon: <PhotoIcon />,
    tint: "[--ios-tint:#ff2d55] dark:[--ios-tint:#ff375f]",
  },
  pdf: {
    background: "bg-[#ff3b30]",
    icon: <DocIcon />,
    tint: "[--ios-tint:#ff3b30] dark:[--ios-tint:#ff453a]",
  },
  media: {
    background: "bg-[#ff9500]",
    icon: <FilmIcon />,
    tint: "[--ios-tint:#f08000] dark:[--ios-tint:#ff9f0a]",
  },
  data: {
    background: "bg-[#30b0c7]",
    icon: <TableIcon />,
    tint: "[--ios-tint:#0f8fa6] dark:[--ios-tint:#40c8e0]",
  },
  developer: {
    background: "bg-[#3a3a3c]",
    icon: <CodeIcon />,
    tint: "[--ios-tint:#5856d6] dark:[--ios-tint:#7d7aff]",
  },
  text: {
    background: "bg-[#007aff]",
    icon: <TextFormatIcon />,
    tint: "[--ios-tint:#007aff] dark:[--ios-tint:#0a84ff]",
  },
  design: {
    background: "bg-[#af52de]",
    icon: <PaletteIcon />,
    tint: "[--ios-tint:#af52de] dark:[--ios-tint:#bf5af2]",
  },
  files: {
    background: "bg-[#32ade6]",
    icon: <FolderIcon />,
    tint: "[--ios-tint:#0a84c6] dark:[--ios-tint:#64d2ff]",
  },
  calculators: {
    background: "bg-[#636366]",
    icon: <CalculatorIcon />,
    tint: "[--ios-tint:#f08000] dark:[--ios-tint:#ff9f0a]",
  },
  utilities: {
    background: "bg-[#34c759]",
    icon: <WrenchIcon />,
    tint: "[--ios-tint:#248a3d] dark:[--ios-tint:#30d158]",
  },
  social: {
    background: "bg-[#5856d6]",
    icon: <ShareIcon />,
    tint: "[--ios-tint:#5856d6] dark:[--ios-tint:#7d7aff]",
  },
  security: {
    background: "bg-[#00c7be]",
    icon: <LockIcon />,
    tint: "[--ios-tint:#00a59c] dark:[--ios-tint:#63e6e2]",
  },
};
