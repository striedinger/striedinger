import type { CollectedImage } from "../batch-shared/use-image-collection";

import { ToolPreviewSurface } from "../../../../../../components/tools/tool-preview-surface";
import { getSplitRegion, type SplitOptions, type Tile, type TileOrder } from "./split-geometry";

interface SplitPreviewProps {
  image: CollectedImage;
  label: string;
  options: SplitOptions;
  order: TileOrder;
  tiles: readonly Tile[];
}

/** The image with the cut lines drawn over it, each tile numbered in the order its file sorts. */
export function SplitPreview({ image, label, options, order, tiles }: SplitPreviewProps) {
  const region = getSplitRegion(image.width, image.height, options);
  const fontSize = Math.max(
    12,
    Math.min(
      ...tiles.map(function toShortSide(tile) {
        return Math.min(tile.width, tile.height);
      }),
    ) * 0.22,
  );
  const outsidePath = `M0 0H${image.width}V${image.height}H0Z M${region.x} ${region.y}h${region.width}v${region.height}h${-region.width}Z`;

  return (
    <ToolPreviewSurface className="p-4">
      <div className="relative">
        {/* oxlint-disable-next-line nextjs/no-img-element -- Object URLs of local files cannot go through the Next.js image optimizer. */}
        <img
          src={image.url}
          alt={label}
          draggable={false}
          className="block max-h-[min(60vh,36rem)] w-auto max-w-full"
        />
        <svg
          aria-hidden="true"
          viewBox={`0 0 ${image.width} ${image.height}`}
          preserveAspectRatio="none"
          className="absolute inset-0 size-full"
        >
          <path d={outsidePath} fillRule="evenodd" className="fill-black/55" />
          {tiles.map(function renderTile(tile, index) {
            const number = order === "posting" ? tiles.length - index : index + 1;
            return (
              <g key={`${tile.row}-${tile.column}`}>
                <rect
                  x={tile.x}
                  y={tile.y}
                  width={tile.width}
                  height={tile.height}
                  vectorEffect="non-scaling-stroke"
                  className="fill-none stroke-white stroke-2"
                />
                <text
                  x={tile.x + tile.width / 2}
                  y={tile.y + tile.height / 2}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize={fontSize}
                  className="fill-white stroke-black/50 font-semibold [paint-order:stroke]"
                  strokeWidth={fontSize * 0.08}
                >
                  {number}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </ToolPreviewSurface>
  );
}
