"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";

import {
  getPermissionMask,
  hasBit,
  permissionBits,
  permissionClasses,
  toggleBit,
  type FileMode,
  type PermissionBit,
  type PermissionClass,
} from "./chmod";

interface PermissionGridProps {
  readonly bitLabels: Readonly<Record<PermissionBit, string>>;
  readonly classLabels: Readonly<Record<PermissionClass, string>>;
  readonly label: string;
  readonly mode: FileMode;
  readonly onChange: (mode: FileMode) => void;
}

export function PermissionGrid({
  bitLabels,
  classLabels,
  label,
  mode,
  onChange,
}: PermissionGridProps): React.JSX.Element {
  return (
    <table
      aria-label={label}
      className="w-full table-fixed border-collapse overflow-hidden rounded-ios-xl bg-ios-grouped-cell"
    >
      <thead>
        <tr>
          <td className="w-2/5">
            <span className="sr-only">{label}</span>
          </td>
          {permissionBits.map(function renderBitHeader(bit) {
            return (
              <th key={bit} scope="col" className="px-1 pt-3 pb-1">
                <Text
                  as="span"
                  className="text-ios-footnote font-semibold text-ios-secondary-label"
                >
                  {bitLabels[bit]}
                </Text>
              </th>
            );
          })}
        </tr>
      </thead>
      <tbody>
        {permissionClasses.map(function renderClassRow(permissionClass) {
          return (
            <tr key={permissionClass} className="border-t border-ios-separator first:border-t-0">
              <th scope="row" className="px-4 py-2.5 text-left">
                <Text as="span" className="text-ios-body font-normal text-ios-label">
                  {classLabels[permissionClass]}
                </Text>
              </th>
              {permissionBits.map(function renderBitCell(bit) {
                const mask = getPermissionMask(permissionClass, bit);
                return (
                  <td key={bit} className="text-center">
                    <input
                      type="checkbox"
                      checked={hasBit(mode, mask)}
                      aria-label={`${classLabels[permissionClass]} ${bitLabels[bit]}`}
                      className="size-5.5 cursor-pointer accent-ios-tint"
                      onChange={function toggle() {
                        onChange(toggleBit(mode, mask));
                      }}
                    />
                  </td>
                );
              })}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
