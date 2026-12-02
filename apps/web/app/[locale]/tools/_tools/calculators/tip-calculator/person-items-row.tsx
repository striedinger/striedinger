"use client";

import { cn } from "@workspace/ui/lib/utils";

import { toolRowInputClassName } from "../../../../../../components/tools/tool-row-styles";
import { RemoveButton } from "../shared/remove-button";

interface PersonItemsRowProps {
  invalid: boolean;
  items: string;
  itemsLabel: string;
  name: string;
  nameLabel: string;
  onChange: (name: string, items: string) => void;
  onRemove?: (() => void) | undefined;
  removeLabel: string;
}

/** One diner: a name and the amounts of what they ordered, typed as a sum. */
export function PersonItemsRow({
  invalid,
  items,
  itemsLabel,
  name,
  nameLabel,
  onChange,
  onRemove,
  removeLabel,
}: PersonItemsRowProps) {
  return (
    <li className="relative flex min-h-11 items-center gap-3 px-4 py-1.5 not-last:after:absolute not-last:after:right-0 not-last:after:bottom-0 not-last:after:left-4 not-last:after:h-px not-last:after:scale-y-50 not-last:after:bg-ios-separator">
      <input
        type="text"
        aria-label={nameLabel}
        placeholder={nameLabel}
        value={name}
        autoComplete="off"
        className="w-28 shrink-0 bg-transparent text-ios-body text-ios-label caret-ios-tint outline-none placeholder:text-ios-label"
        onChange={function updateName(event) {
          onChange(event.currentTarget.value, items);
        }}
      />
      <input
        type="text"
        inputMode="decimal"
        aria-label={`${name || nameLabel}: ${itemsLabel}`}
        aria-invalid={invalid || undefined}
        placeholder={itemsLabel}
        value={items}
        autoComplete="off"
        className={cn(toolRowInputClassName, invalid && "text-ios-red focus:text-ios-red")}
        onChange={function updateItems(event) {
          onChange(name, event.currentTarget.value);
        }}
      />
      {onRemove ? (
        <RemoveButton label={`${removeLabel} ${name || nameLabel}`} onClick={onRemove} />
      ) : null}
    </li>
  );
}
