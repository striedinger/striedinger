import { Text } from "@workspace/ui/components/text";

interface StatTileProps {
  label: string;
  value: string;
}

/** A large figure with its caption, like a summary tile in Health or Fitness. */
export function StatTile({ label, value }: StatTileProps) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5 rounded-ios-xl bg-ios-grouped-cell px-4 py-3">
      <Text as="span" className="truncate text-ios-title2 font-bold text-ios-label tabular-nums">
        {value}
      </Text>
      <Text as="span" className="truncate text-ios-footnote text-ios-secondary-label">
        {label}
      </Text>
    </div>
  );
}
