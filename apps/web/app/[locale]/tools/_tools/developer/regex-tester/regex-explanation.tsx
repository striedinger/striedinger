import type * as React from "react";

import { Text } from "@workspace/ui/components/text";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { RegexToken } from "./regex-explain";
import type { RegexTesterMessageKey } from "./regex-tester-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { describeRegexToken } from "./describe-regex-token";

interface RegexExplanationProps {
  readonly flags: string;
  readonly messages: ToolMessages<RegexTesterMessageKey>;
  readonly tokens: readonly RegexToken[];
}

const depthPaddingClassNames = ["pl-4", "pl-8", "pl-12", "pl-16", "pl-20"] as const;
const explainedTokenLimit = 300;

export function RegexExplanation<Props extends RegexExplanationProps>({
  flags,
  messages,
  tokens,
}: Readonly<Props>): React.JSX.Element {
  return (
    <IosListSection className="px-0" header={messages.Explanation}>
      {tokens.slice(0, explainedTokenLimit).map(function renderToken<TokenType extends RegexToken>(
        token: Readonly<TokenType>,
      ) {
        return (
          <li
            key={token.start}
            className={`flex items-baseline gap-3 py-2 pr-4 not-last:border-b not-last:border-ios-separator ${depthPaddingClassNames[Math.min(token.depth, depthPaddingClassNames.length - 1)] ?? ""}`}
          >
            <Text
              as="code"
              family="mono"
              className="shrink-0 rounded-ios-xs bg-ios-fill px-1.5 text-ios-subheadline text-ios-tint"
            >
              {token.source}
            </Text>
            <Text as="span" className="min-w-0 text-ios-subheadline text-ios-label">
              {describeRegexToken(token, flags, messages)}
              {token.lazy ? (
                <span className="text-ios-secondary-label">
                  {" · "}
                  {messages["As few times as possible"]}
                </span>
              ) : null}
            </Text>
          </li>
        );
      })}
    </IosListSection>
  );
}
