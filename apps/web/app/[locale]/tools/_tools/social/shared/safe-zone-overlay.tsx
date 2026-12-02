import type { SafeZone, ZoneLabelKey } from "./social-sizes";

interface SafeZoneOverlayProps {
  height: number;
  labels: Readonly<Record<ZoneLabelKey, string>>;
  width: number;
  zones: readonly SafeZone[];
}

/**
 * Draws a platform's covered areas and visibility guides over a preview, in the image's own
 * pixel coordinates, without touching the exported image.
 */
export function SafeZoneOverlay({ height, labels, width, zones }: SafeZoneOverlayProps) {
  const fontSize = Math.round(Math.min(width, height) * 0.035);
  const strokeWidth = Math.max(2, Math.round(Math.min(width, height) * 0.004));

  return (
    <svg
      aria-hidden="true"
      viewBox={`0 0 ${width} ${height}`}
      className="pointer-events-none absolute inset-0 size-full overflow-visible"
    >
      {zones.map(function renderZone(zone) {
        const x = zone.x * width;
        const y = zone.y * height;
        const zoneWidth = zone.width * width;
        const zoneHeight = zone.height * height;
        const isCover = zone.kind === "cover";
        const shapeProps = {
          className: isCover ? "fill-ios-red/25 stroke-ios-red" : "fill-none stroke-ios-yellow",
          strokeWidth,
          strokeDasharray: `${strokeWidth * 4} ${strokeWidth * 3}`,
        };
        return (
          <g key={`${zone.label}-${zone.x}-${zone.y}`}>
            {zone.shape === "circle" ? (
              <ellipse
                cx={x + zoneWidth / 2}
                cy={y + zoneHeight / 2}
                rx={zoneWidth / 2}
                ry={zoneHeight / 2}
                {...shapeProps}
              />
            ) : (
              <rect x={x} y={y} width={zoneWidth} height={zoneHeight} {...shapeProps} />
            )}
            <text
              x={x + strokeWidth * 3}
              y={Math.min(height - strokeWidth * 3, y + fontSize * 1.2)}
              fontSize={fontSize}
              fontWeight={600}
              className={isCover ? "fill-white" : "fill-ios-yellow"}
              paintOrder="stroke"
              stroke="rgb(0 0 0 / 0.55)"
              strokeWidth={fontSize * 0.15}
            >
              {labels[zone.label]}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
