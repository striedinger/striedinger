import type * as React from "react";

import { CheckCircleIcon } from "@workspace/icons/check-circle-icon";
import { Text } from "@workspace/ui/components/text";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { TableInspection } from "./inspect-table";
import type { TableInspectionMessageKey } from "./table-inspection-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { getNumberFormat } from "../../../../../../lib/intl-cache";

interface TableInspectionListProps {
  readonly inspection: TableInspection;
  readonly locale: string;
  readonly messages: ToolMessages<TableInspectionMessageKey>;
}

interface InspectionProblem {
  readonly description: string;
  readonly id: string;
  readonly line: number;
}

const maximumListedProblems = 200;

export function TableInspectionList<Props extends TableInspectionListProps>({
  inspection,
  locale,
  messages,
}: Readonly<Props>): React.JSX.Element {
  const numberFormat = getNumberFormat(locale, {});
  const headerProblems = [
    ...inspection.duplicateHeaders.map(function describeDuplicate(name) {
      return formatMessage(messages["The name “{name}” appears more than once."], { name });
    }),
    inspection.emptyHeaderCount === 1
      ? messages["1 column has no name."]
      : inspection.emptyHeaderCount > 1
        ? formatMessage(messages["{count} columns have no name."], {
            count: numberFormat.format(inspection.emptyHeaderCount),
          })
        : undefined,
  ].filter(function isPresent(problem): problem is string {
    return problem !== undefined;
  });
  const lineProblems: InspectionProblem[] = [
    ...inspection.issues.map(function describeIssue(issue) {
      return {
        id: `${issue.kind} ${issue.line}`,
        line: issue.line,
        description:
          issue.kind === "unterminated-quote"
            ? messages["A quoted field is never closed."]
            : messages["A quote appears inside an unquoted field."],
      };
    }),
    ...inspection.raggedRows.map(function describeRaggedRow(row) {
      return {
        id: `ragged ${row.line}`,
        line: row.line,
        description: formatMessage(messages["{count} cells; the first row has {expected}."], {
          count: numberFormat.format(row.cellCount),
          expected: numberFormat.format(inspection.expectedCellCount),
        }),
      };
    }),
  ].toSorted(function byLine(
    left: { readonly id: string; readonly line: number; readonly description: string },
    right: { readonly id: string; readonly line: number; readonly description: string },
  ) {
    return left.line - right.line;
  });
  const isTruncated =
    inspection.raggedRows.length >= maximumListedProblems ||
    inspection.issues.length >= maximumListedProblems;

  if (headerProblems.length === 0 && lineProblems.length === 0) {
    return (
      <Text className="flex items-center gap-1.5 px-5 text-ios-subheadline font-semibold text-ios-green [&_svg]:size-4.5">
        <CheckCircleIcon aria-hidden="true" />
        {messages["No structural problems found."]}
      </Text>
    );
  }

  return (
    <IosListSection
      className="px-0"
      header={messages.Checks}
      footer={
        isTruncated
          ? formatMessage(messages["Only the first {count} problems of each kind are listed."], {
              count: numberFormat.format(maximumListedProblems),
            })
          : undefined
      }
    >
      {headerProblems.map(function renderHeaderProblem(problem) {
        return (
          <IosValueRow key={problem} label={messages.Header} value={problem} status="warning" />
        );
      })}
      {lineProblems.map(function renderLineProblem(problem) {
        return (
          <IosValueRow
            key={problem.id}
            label={formatMessage(messages["Line {line}"], {
              line: numberFormat.format(problem.line),
            })}
            value={problem.description}
            status="warning"
          />
        );
      })}
    </IosListSection>
  );
}
