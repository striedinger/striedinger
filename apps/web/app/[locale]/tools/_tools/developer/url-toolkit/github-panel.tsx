"use client";
import type * as React from "react";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { UrlToolkitMessageKey } from "./url-toolkit-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolCopyValueRow } from "../../../../../../components/tools/tool-copy-value-row";
import { EditableValueRow } from "../web-shared/editable-value-row";
import { getGithubLinks, parseGithubUrl } from "./url-tools";

interface GithubPanelProps {
  readonly messages: ToolMessages<UrlToolkitMessageKey>;
}

export function GithubPanel({ messages }: GithubPanelProps): React.JSX.Element {
  const [input, setInput] = useState(
    "https://github.com/vercel/next.js/blob/canary/packages/next/package.json",
  );
  const location = parseGithubUrl(input);
  const links = location ? getGithubLinks(location) : undefined;
  const sections: [string, [string, string][]][] =
    location && links
      ? [
          [
            messages.GitHub,
            [
              [messages.Owner, location.owner],
              [messages.Repository, location.repo],
              [messages["Branch or ref"], location.ref || messages["Default branch"]],
              [messages.Path, location.path],
            ],
          ],
          [
            messages.URL,
            [
              [messages["Repository page"], links.repository],
              [messages["File page"], links.blob],
              [messages["Folder page"], links.tree],
              [messages["Raw file"], links.raw],
              [messages["jsDelivr CDN"], links.jsdelivr],
              [messages["Download ZIP"], links.zip],
            ],
          ],
          [
            messages["Clone command"],
            [
              [messages["Clone with HTTPS"], links.cloneHttps],
              [messages["Clone with SSH"], links.cloneSsh],
              [messages["Clone command"], links.cloneCommand],
            ],
          ],
        ]
      : [];

  return (
    <>
      <IosListSection
        className="px-0"
        footer={
          location ? undefined : (
            <span role="alert" className="text-ios-red">
              {messages["Paste a repository, folder, file, raw, or SSH link from GitHub."]}
            </span>
          )
        }
      >
        <EditableValueRow
          label={messages["GitHub link"]}
          value={input}
          invalid={!location}
          placeholder="https://github.com/owner/repo"
          copyLabel={messages.Copy}
          copiedLabel={messages.Copied}
          onChange={setInput}
        />
      </IosListSection>
      {sections.map(function renderSection([heading, rows]: readonly [
        string,
        readonly (readonly [string, string])[],
      ]) {
        return (
          <IosListSection key={heading} className="px-0" header={heading}>
            {rows
              .filter(function hasValue([, value]: readonly [string, string]) {
                return value !== "";
              })
              .map(function renderRow([label, value]: readonly [string, string]) {
                return (
                  <ToolCopyValueRow
                    key={label}
                    label={label}
                    value={value}
                    monospace
                    copyLabel={messages.Copy}
                    copiedLabel={messages.Copied}
                  />
                );
              })}
          </IosListSection>
        );
      })}
    </>
  );
}
