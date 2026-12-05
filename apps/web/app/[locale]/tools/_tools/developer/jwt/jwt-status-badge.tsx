import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";

interface JwtStatusBadgeProps {
  text: string;
  tone: "positive" | "negative" | "warning";
}

const toneClassNames = {
  positive: { text: "text-ios-green", dot: "bg-ios-green" },
  negative: { text: "text-ios-red", dot: "bg-ios-red" },
  warning: { text: "text-ios-orange", dot: "bg-ios-orange" },
} as const;

/** A colored status line, such as whether a signature verified. */
export function JwtStatusBadge({ text, tone }: JwtStatusBadgeProps) {
  return (
    <Text
      as="span"
      role="status"
      className={cn(
        "inline-flex items-center gap-1.5 text-ios-footnote font-semibold",
        toneClassNames[tone].text,
      )}
    >
      <span aria-hidden="true" className={cn("size-2 rounded-full", toneClassNames[tone].dot)} />
      {text}
    </Text>
  );
}
