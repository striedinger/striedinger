import { Text } from "@workspace/ui/components/text";

interface RatioPreviewProps {
  height: number;
  label: string;
  width: number;
}

/** A rectangle drawn at the given proportions, fitted inside a fixed-height frame. */
export function RatioPreview({ height, label, width }: RatioPreviewProps) {
  return (
    <div className="relative flex h-56 items-center justify-center rounded-ios-xl bg-ios-grouped-cell p-4">
      <svg
        className="size-full"
        viewBox={`0 0 ${String(width)} ${String(height)}`}
        preserveAspectRatio="xMidYMid meet"
        aria-hidden="true"
      >
        <rect
          width={width}
          height={height}
          className="fill-ios-tint/15 stroke-ios-tint"
          strokeWidth={2}
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <Text as="span" className="absolute text-ios-title3 font-semibold text-ios-tint tabular-nums">
        {label}
      </Text>
    </div>
  );
}
