import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";

interface CompareBadgeProps {
  label: string;
  side: "left" | "right";
}

/** A small glass label naming the image shown in a corner of the stage. */
export function CompareBadge({ label, side }: CompareBadgeProps) {
  return (
    <Text
      as="span"
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute top-3 z-10 rounded-full bg-black/55 px-2.5 py-1 text-ios-caption1 font-semibold text-white backdrop-blur-sm",
        side === "left" ? "left-3" : "right-3",
      )}
    >
      {label}
    </Text>
  );
}
