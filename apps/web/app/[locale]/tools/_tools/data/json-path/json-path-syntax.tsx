import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { JsonPathMessageKey } from "./json-path-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";

const syntaxRows = [
  ["$", "The root of the document"],
  ["@", "The current item, inside a filter"],
  [".name", "A child by name"],
  ["['first name']", "A child whose name has spaces or symbols"],
  ["..name", "Every descendant with this name"],
  ["* or [*]", "Every child"],
  ["[0], [-1]", "An array item; negative counts from the end"],
  ["[0,2], ['a','b']", "Several items or names"],
  ["[start:end:step]", "A slice: start, end (exclusive), and step"],
  ["[?(@.price < 10)]", "Items that match a condition"],
  ["== != < <= > >=", "Comparisons"],
  ["&& || !", "Combine conditions with and, or, and not"],
  ["@.name =~ /^a/i", "Matches a regular expression"],
  ["length(@.tags)", "Length of a string, array, or object"],
  ["count(@.tags[*])", "Number of matches of a query"],
  [
    ".length() .min() .max() .avg() .sum() .keys()",
    "Length, minimum, maximum, average, sum, or keys of each match",
  ],
] as const satisfies ReadonlyArray<readonly [string, JsonPathMessageKey]>;

interface JsonPathSyntaxProps {
  messages: ToolMessages<JsonPathMessageKey>;
}

/** A quick reference of the JSONPath syntax the tester understands. */
export function JsonPathSyntax({ messages }: JsonPathSyntaxProps) {
  return (
    <IosListSection className="px-0" header={messages.Syntax}>
      {syntaxRows.map(function renderRow([syntax, description]) {
        return (
          <IosValueRow key={syntax} label={syntax} monospaceLabel value={messages[description]} />
        );
      })}
    </IosListSection>
  );
}
