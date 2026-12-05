import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";

interface ListActionRowProps {
  disabled?: boolean;
  label: string;
  onClick: () => void;
  tone?: "tint" | "destructive";
}

/** A tappable row in an inset grouped list that runs an action, like "Apply" in Settings. */
export function ListActionRow({
  disabled = false,
  label,
  onClick,
  tone = "tint",
}: ListActionRowProps) {
  return (
    <li className="relative not-last:after:absolute not-last:after:right-0 not-last:after:bottom-0 not-last:after:left-4 not-last:after:h-px not-last:after:scale-y-50 not-last:after:bg-ios-separator">
      <button
        type="button"
        disabled={disabled}
        className="flex min-h-11 w-full items-center px-4 py-2 text-left outline-none select-none focus-visible:bg-ios-fill active:bg-ios-fill disabled:opacity-40"
        onClick={onClick}
      >
        <Text
          as="span"
          className={cn("text-ios-body", tone === "tint" ? "text-ios-tint" : "text-ios-red")}
        >
          {label}
        </Text>
      </button>
    </li>
  );
}
