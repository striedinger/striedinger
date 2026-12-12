import type * as React from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { DevReferenceMessageKey } from "./dev-reference-messages";

import { asciiTable } from "./ascii-table";
import { matchesQuery } from "./reference-search";

interface AsciiSectionProps {
  readonly messages: ToolMessages<DevReferenceMessageKey>;
  readonly query: string;
}

const cellClassName = "px-3 py-2 text-left whitespace-nowrap";

export function AsciiSection({ messages, query }: AsciiSectionProps): React.JSX.Element | null {
  const trimmedQuery = query.trim();
  const entries = asciiTable.filter(function matchesEntry(entry) {
    if (trimmedQuery.length === 1)
      return entry.character === trimmedQuery || String(entry.decimal) === trimmedQuery;
    const name = entry.name ? messages[entry.name] : "";
    return matchesQuery(query, [
      String(entry.decimal),
      `0x${entry.hex}`,
      entry.octal,
      entry.binary,
      entry.character,
      entry.html,
      entry.name ?? "",
      name,
    ]);
  });
  if (entries.length === 0) return null;
  return (
    <div className="overflow-x-auto rounded-ios-xl bg-ios-grouped-cell">
      <table className="w-full border-collapse font-mono text-ios-footnote text-ios-label">
        <thead className="text-ios-caption1 text-ios-secondary-label">
          <tr className="border-b border-ios-separator">
            <th scope="col" className={cellClassName}>
              {messages.Decimal}
            </th>
            <th scope="col" className={cellClassName}>
              {messages.Hex}
            </th>
            <th scope="col" className={cellClassName}>
              {messages.Octal}
            </th>
            <th scope="col" className={cellClassName}>
              {messages.Binary}
            </th>
            <th scope="col" className={cellClassName}>
              {messages.Character}
            </th>
            <th scope="col" className={cellClassName}>
              {messages.HTML}
            </th>
            <th scope="col" className={cellClassName}>
              {messages.Name}
            </th>
          </tr>
        </thead>
        <tbody>
          {entries.map(function renderEntry(entry) {
            return (
              <tr key={entry.decimal} className="border-b border-ios-separator/50 last:border-b-0">
                <th scope="row" className={cellClassName}>
                  {entry.decimal}
                </th>
                <td className={cellClassName}>{entry.hex}</td>
                <td className={cellClassName}>{entry.octal}</td>
                <td className={cellClassName}>{entry.binary}</td>
                <td className={entry.isControl ? `${cellClassName} text-ios-tint` : cellClassName}>
                  {entry.character}
                </td>
                <td className={cellClassName}>{entry.html}</td>
                <td className={`${cellClassName} font-sans text-ios-secondary-label`}>
                  {entry.name ? messages[entry.name] : "—"}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
