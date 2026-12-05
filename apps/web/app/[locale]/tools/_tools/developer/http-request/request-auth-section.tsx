"use client";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { HttpRequestMessageKey } from "./http-request-messages";
import type { AuthType, RequestDraft } from "./request-model";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";

interface RequestAuthSectionProps {
  draft: RequestDraft;
  messages: ToolMessages<HttpRequestMessageKey>;
  onChange: (change: Partial<RequestDraft>) => void;
}

export function RequestAuthSection({ draft, messages, onChange }: RequestAuthSectionProps) {
  const authLabels: Readonly<Record<AuthType, string>> = {
    none: messages.None,
    basic: messages.Basic,
    bearer: messages["Bearer token"],
  };

  return (
    <IosListSection className="px-0" header={messages.Authentication}>
      <ToolSelectRow
        label={messages.Type}
        value={draft.authType}
        options={(["none", "basic", "bearer"] as const).map(function toOption(authType) {
          return { value: authType, label: authLabels[authType] };
        })}
        onChange={function updateAuthType(authType) {
          onChange({ authType });
        }}
      />
      {draft.authType === "basic" ? (
        <>
          <ToolTextInputRow
            label={messages.Username}
            value={draft.username}
            onChange={function updateUsername(username) {
              onChange({ username });
            }}
          />
          <ToolTextInputRow
            label={messages.Password}
            type="password"
            value={draft.password}
            onChange={function updatePassword(password) {
              onChange({ password });
            }}
          />
        </>
      ) : null}
      {draft.authType === "bearer" ? (
        <ToolTextInputRow
          label={messages.Token}
          type="password"
          monospace
          value={draft.token}
          onChange={function updateToken(token) {
            onChange({ token });
          }}
        />
      ) : null}
    </IosListSection>
  );
}
