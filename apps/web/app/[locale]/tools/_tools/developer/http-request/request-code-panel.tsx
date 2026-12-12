"use client";
import type * as React from "react";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { CodeTarget } from "./code-generators";
import type { HttpRequestMessageKey } from "./http-request-messages";
import type { ResolvedRequest } from "./request-model";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolCopyButton } from "../../../../../../components/tools/tool-copy-button";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";
import { codeTargetLabels, codeTargets, generateCode } from "./code-generators";

interface RequestCodePanelProps {
  readonly messages: ToolMessages<HttpRequestMessageKey>;
  readonly request: ResolvedRequest;
}

export function RequestCodePanel<Props extends RequestCodePanelProps>({
  messages,
  request,
}: Readonly<Props>): React.JSX.Element {
  const [target, setTarget] = useState<CodeTarget>("curl");
  const code = generateCode(request, target);

  return (
    <>
      <IosListSection className="px-0" header={messages.Code}>
        <ToolSelectRow
          label={messages.Language}
          value={target}
          options={codeTargets.map(function toOption(codeTarget) {
            return { value: codeTarget, label: codeTargetLabels[codeTarget] };
          })}
          onChange={setTarget}
        />
      </IosListSection>
      <ToolTextPane
        heading={codeTargetLabels[target]}
        value={code}
        monospace
        size="lg"
        action={<ToolCopyButton label={messages.Copy} copiedLabel={messages.Copied} value={code} />}
      />
    </>
  );
}
