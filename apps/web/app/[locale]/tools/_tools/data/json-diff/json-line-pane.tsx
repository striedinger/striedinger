import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";

import type { JsonLine, JsonLineMark } from "./json-lines";

interface JsonLinePaneProps {
  heading: string;
  lines: readonly JsonLine[];
}

const markClassNames: Readonly<Record<JsonLineMark, string>> = {
  added: "bg-ios-green/15",
  removed: "bg-ios-red/15",
  changed: "bg-ios-orange/15",
};

const markSymbols: Readonly<Record<JsonLineMark, string>> = {
  added: "+",
  removed: "−",
  changed: "~",
};

/** One pretty-printed document with its changed lines tinted and marked. */
export function JsonLinePane({ heading, lines }: JsonLinePaneProps) {
  return (
    <section aria-label={heading} className="flex min-w-0 flex-col">
      <Text
        as="h3"
        className="px-5 pb-1.5 text-ios-subheadline font-semibold text-ios-secondary-label"
      >
        {heading}
      </Text>
      <div className="h-128 overflow-auto overscroll-contain rounded-ios-xl bg-ios-grouped-cell py-2">
        <ol className="m-0 min-w-max list-none p-0 font-mono text-ios-footnote">
          {lines.map(function renderLine(line, lineIndex) {
            const lineNumber = lineIndex + 1;
            return (
              <li
                key={`line-${String(lineNumber)}`}
                className={cn("flex gap-2 pr-4", line.mark && markClassNames[line.mark])}
              >
                <span
                  aria-hidden="true"
                  className="w-10 shrink-0 text-right text-ios-tertiary-label select-none"
                >
                  {lineNumber}
                </span>
                <span aria-hidden={!line.mark} className="w-3 shrink-0 text-ios-secondary-label">
                  {line.mark ? markSymbols[line.mark] : ""}
                </span>
                <span
                  className="whitespace-pre text-ios-label"
                  style={{ paddingLeft: `${line.depth * 2}ch` }}
                >
                  {line.text}
                </span>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
