import type * as React from "react";

import { cn } from "@workspace/ui/lib/utils";

import { formatOffset, toAsciiCharacter, toHexByte } from "./hex-format";

interface HexRowProps {
  readonly bytes: Uint8Array | null;
  readonly focus: number;
  readonly length: number;
  readonly offsetDigits: number;
  readonly rowStart: number;
  readonly selectionEnd: number;
  readonly selectionStart: number;
}

const columns = Array.from({ length: 16 }, function createColumn(_, index) {
  return index;
});

export function HexRow<Props extends HexRowProps>({
  bytes,
  focus,
  length,
  offsetDigits,
  rowStart,
  selectionEnd,
  selectionStart,
}: Readonly<Props>): React.JSX.Element {
  function cellClassName(offset: number) {
    if (offset === focus) return "rounded-ios-xs bg-ios-tint text-white";
    if (offset >= selectionStart && offset <= selectionEnd) return "bg-ios-tint/20 text-ios-label";
    return "text-ios-label";
  }

  return (
    <tr className="flex h-6 items-center px-3 leading-6 whitespace-pre">
      <th scope="row" className="mr-4 font-normal text-ios-tertiary-label">
        {formatOffset(rowStart, offsetDigits)}
      </th>
      {columns.map(function renderHexCell(column) {
        const offset = rowStart + column;
        const byte = bytes?.[column];
        const isPresent = column < length;
        return (
          <td
            key={column}
            aria-selected={isPresent && offset >= selectionStart && offset <= selectionEnd}
            data-offset={isPresent ? offset : undefined}
            className={cn(
              "w-6 cursor-default text-center",
              column === 8 && "ml-2",
              isPresent && cellClassName(offset),
            )}
          >
            {isPresent && byte !== undefined ? toHexByte(byte) : "  "}
          </td>
        );
      })}
      <td aria-hidden="true" className="ml-4 flex">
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
      </td>
    </tr>
  );
}
