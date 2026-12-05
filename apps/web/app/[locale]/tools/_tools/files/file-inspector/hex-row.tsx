import { cn } from "@workspace/ui/lib/utils";

import { formatOffset, toAsciiCharacter, toHexByte } from "./hex-format";

interface HexRowProps {
  /** The bytes of this row, or `null` while they load. */
  bytes: Uint8Array | null;
  focus: number;
  length: number;
  offsetDigits: number;
  rowStart: number;
  selectionEnd: number;
  selectionStart: number;
}

const columns = Array.from({ length: 16 }, function createColumn(_, index) {
  return index;
});

/** One line of the hex viewer: the offset, sixteen bytes in hex, and the same bytes as text. */
export function HexRow({
  bytes,
  focus,
  length,
  offsetDigits,
  rowStart,
  selectionEnd,
  selectionStart,
}: HexRowProps) {
  function cellClassName(offset: number) {
    if (offset === focus) return "rounded-ios-xs bg-ios-tint text-white";
    if (offset >= selectionStart && offset <= selectionEnd) return "bg-ios-tint/20 text-ios-label";
    return "text-ios-label";
  }

  return (
    <div role="row" className="flex h-6 items-center gap-4 px-3 leading-6 whitespace-pre">
      <span role="rowheader" className="text-ios-tertiary-label">
        {formatOffset(rowStart, offsetDigits)}
      </span>
      <span className="flex">
        {columns.map(function renderHexCell(column) {
          const offset = rowStart + column;
          const byte = bytes?.[column];
          const isPresent = column < length;
          return (
            <span
              key={column}
              role="gridcell"
              aria-selected={isPresent && offset >= selectionStart && offset <= selectionEnd}
              data-offset={isPresent ? offset : undefined}
              className={cn(
                "w-6 cursor-default text-center",
                column === 8 && "ml-2",
                isPresent && cellClassName(offset),
              )}
            >
              {isPresent && byte !== undefined ? toHexByte(byte) : "  "}
            </span>
          );
        })}
      </span>
      <span aria-hidden="true" className="flex">
        {columns.map(function renderAsciiCell(column) {
          const offset = rowStart + column;
          const byte = bytes?.[column];
          const isPresent = column < length;
          return (
            <span
              key={column}
              data-offset={isPresent ? offset : undefined}
              className={cn(
                "w-2.5 cursor-default text-center",
                isPresent ? cellClassName(offset) : null,
                byte !== undefined &&
                  (byte < 0x20 || byte >= 0x7f) &&
                  offset !== focus &&
                  "text-ios-tertiary-label",
              )}
            >
              {isPresent && byte !== undefined ? toAsciiCharacter(byte) : " "}
            </span>
          );
        })}
      </span>
    </div>
  );
}
