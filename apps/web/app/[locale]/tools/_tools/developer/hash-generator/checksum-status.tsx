import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";

interface ChecksumStatusProps {
  matches: boolean;
  text: string;
}

/** A green or red badge saying whether a digest matches the expected checksum. */
export function ChecksumStatus({ matches, text }: ChecksumStatusProps) {
  return (
    <Text
      as="span"
      role="status"
      className={cn(
        "inline-flex items-center gap-1.5 text-ios-footnote font-semibold",
        matches ? "text-ios-green" : "text-ios-red",
      )}
    >
      <span
        aria-hidden="true"
        className={cn("size-2 rounded-full", matches ? "bg-ios-green" : "bg-ios-red")}
      />
      {text}
    </Text>
  );
}
