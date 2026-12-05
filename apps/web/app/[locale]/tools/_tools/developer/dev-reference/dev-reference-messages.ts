import type { AsciiName } from "./ascii-table";

import { asciiControlNames } from "./ascii-table";
import { gitCommandGroups } from "./git-commands";
import { httpHeaders } from "./http-headers";
import { httpStatusClasses, httpStatuses } from "./http-statuses";

type GitText =
  | (typeof gitCommandGroups)[number]["title"]
  | (typeof gitCommandGroups)[number]["commands"][number]["description"];

const interfaceMessageKeys = [
  "Copy",
  "Copied",
  "Search",
  "Cancel",
  "Clear text",
  "Section",
  "Status codes",
  "Headers",
  "MIME types",
  "ASCII",
  "Git",
  "Request",
  "Response",
  "Caching",
  "Security",
  "CORS",
  "Retryable",
  "Cacheable by default",
  "Example",
  "Extension",
  "Type",
  "Decimal",
  "Hex",
  "Octal",
  "Binary",
  "Character",
  "HTML",
  "Name",
  "Space",
  "Delete",
  "No results for “{query}”.",
  "Showing the first {count} matches. Search to narrow the list.",
] as const;

export const devReferenceMessageKeys = [
  ...interfaceMessageKeys,
  ...httpStatusClasses.map(
    function readLabel(statusClass): (typeof httpStatusClasses)[number]["label"] {
      return statusClass.label;
    },
  ),
  ...httpStatuses.map(
    function readDescription(status): (typeof httpStatuses)[number]["description"] {
      return status.description;
    },
  ),
  ...httpHeaders.map(function readDescription(header): (typeof httpHeaders)[number]["description"] {
    return header.description;
  }),
  ...asciiControlNames.map(function readName([, name]): AsciiName {
    return name;
  }),
  ...gitCommandGroups.map(function readTitle(group): GitText {
    return group.title;
  }),
  ...gitCommandGroups.flatMap(function readDescriptions(group): GitText[] {
    return group.commands.map(function readDescription(command): GitText {
      return command.description;
    });
  }),
];

export type DevReferenceMessageKey = (typeof devReferenceMessageKeys)[number];
