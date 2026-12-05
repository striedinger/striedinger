import { CheckIcon } from "@workspace/icons/check-icon";
import { cn } from "@workspace/ui/lib/utils";

interface ToolSelectionCheckboxProps {
  checked: boolean | "mixed";
  disabled?: boolean;
  label: string;
  onToggle: () => void;
}

/** The round selection mark iOS shows beside list rows in edit mode. */
export function ToolSelectionCheckbox({
  checked,
  disabled = false,
  label,
  onToggle,
}: ToolSelectionCheckboxProps) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      className="flex size-11 shrink-0 items-center justify-center outline-none disabled:opacity-30 focus-visible:[&>span]:ring-2 focus-visible:[&>span]:ring-ios-tint/50"
      onClick={onToggle}
    >
      <span
        className={cn(
          "flex size-5.5 items-center justify-center rounded-full text-white transition-colors duration-150 motion-reduce:transition-none [&_svg]:size-3.5",
          checked === false ? "border-2 border-ios-tertiary-label" : "bg-ios-tint",
        )}
      >
        {checked === true ? <CheckIcon strokeWidth={3.4} /> : null}
        {checked === "mixed" ? <span className="h-0.5 w-2.5 rounded-full bg-white" /> : null}
      </span>
    </button>
  );
}
