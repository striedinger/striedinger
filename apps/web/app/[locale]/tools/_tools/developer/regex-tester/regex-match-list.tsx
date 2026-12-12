import type * as React from "react";

import { Text } from "@workspace/ui/components/text";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { RegexMatch } from "./regex-run";
import type { RegexTesterMessageKey } from "./regex-tester-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { occurrenceKey } from "../../../../../../lib/values";
import { RegexGroupValue } from "./regex-group-value";

interface RegexMatchListProps {
  readonly matches: readonly RegexMatch[];
  readonly messages: ToolMessages<RegexTesterMessageKey>;
}

const listedMatchLimit = 200;

export function RegexMatchList<Props extends RegexMatchListProps>({
  matches,
  messages,
}: Readonly<Props>): React.JSX.Element {
  return (
    <IosListSection className="px-0" header={messages.Matches}>
      {matches.slice(0, listedMatchLimit).map(function renderMatch<MatchType extends RegexMatch>(
        match: Readonly<MatchType>,
        position: number,
      ) {
        const nextKey = occurrenceKey();
        return (
          <li
            key={match.index}
            className="flex flex-col gap-1 px-4 py-2.75 not-last:border-b not-last:border-ios-separator"
          >
            <div className="flex items-baseline justify-between gap-3">
              <Text as="span" className="text-ios-footnote font-semibold text-ios-secondary-label">
                {formatMessage(messages["Match {number}"], { number: position + 1 })}
              </Text>
              <Text as="span" className="text-ios-footnote text-ios-tertiary-label tabular-nums">
                {formatMessage(messages["Index {start}–{end}"], {
                  start: match.index,
                  end: match.end,
                })}
              </Text>
            </div>
            <Text as="span" family="mono" className="text-ios-body wrap-anywhere text-ios-label">
              {match.value === "" ? (
                <span className="text-ios-tertiary-label">{messages["Empty match"]}</span>
              ) : (
                match.value
              )}
            </Text>
            {match.groups.length > 0 ? (
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-ios-subheadline">
                {match.groups.map(function renderGroup(group, groupIndex) {
                  const range = match.groupRanges?.[groupIndex];
                  return (
                    <div key={nextKey(JSON.stringify([group, range]))} className="contents">
                      <dt className="font-mono text-ios-secondary-label">${groupIndex + 1}</dt>
                      <dd className="min-w-0 wrap-anywhere">
                        <RegexGroupValue value={group} unmatchedLabel={messages.Unmatched} />
                        {range ? (
                          <span className="ml-2 text-ios-tertiary-label tabular-nums">
                            {range[0]}–{range[1]}
                          </span>
                        ) : null}
                      </dd>
                    </div>
                  );
                })}
                {match.named.map(function renderNamed([name, value]: readonly [
                  string,
                  string | null,
                ]) {
                  return (
                    <div key={name} className="contents">
                      <dt className="font-mono text-ios-secondary-label">{`<${name}>`}</dt>
                      <dd className="min-w-0 wrap-anywhere">
                        <RegexGroupValue value={value} unmatchedLabel={messages.Unmatched} />
                      </dd>
                    </div>
                  );
                })}
              </dl>
            ) : null}
          </li>
        );
      })}
    </IosListSection>
  );
}
