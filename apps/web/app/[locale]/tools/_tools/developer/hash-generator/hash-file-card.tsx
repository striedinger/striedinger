import type * as React from "react";

import { Text } from "@workspace/ui/components/text";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { ChecksumListEntry } from "./hash-algorithms";
import type { FileHashState } from "./hash-files-panel";
import type { HashSettings } from "./hash-generator";
import type { HashGeneratorMessageKey } from "./hash-generator-messages";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { formatBytes } from "../../../../../../lib/format-bytes";
import { ChecksumStatus } from "./checksum-status";
import { describeChecksumMatch } from "./describe-checksum-match";
import { verifyAgainstList } from "./hash-algorithms";
import { HashDigestRows } from "./hash-digest-rows";

interface HashFileCardProps {
  readonly file: File;
  readonly isHmac: boolean;
  readonly listEntries: readonly ChecksumListEntry[] | null;
  readonly messages: ToolMessages<HashGeneratorMessageKey>;
  readonly onRemove: () => void;
  readonly settings: HashSettings;
  readonly state: FileHashState | null;
}

const listStatusLabels = {
  match: "Matches the checksum list",
  mismatch: "Does not match the checksum list",
  "not-listed": "Not in the checksum list",
  "not-computed": "The checksum list uses an algorithm that is not selected",
} as const satisfies Record<ReturnType<typeof verifyAgainstList>, HashGeneratorMessageKey>;

export function HashFileCard<Props extends HashFileCardProps>({
  file,
  isHmac,
  listEntries,
  messages,
  onRemove,
  settings,
  state,
}: Readonly<Props>): React.JSX.Element {
  const digests = state?.digests ?? null;
  const expectedStatus = digests
    ? describeChecksumMatch(settings.expected, digests, messages)
    : null;
  const listStatus =
    digests && listEntries ? verifyAgainstList(file.name, digests, listEntries) : null;
  let progressText = messages.Waiting;
  if (state?.failed ?? false) progressText = messages["This file could not be read."];
  else if (state && !digests) {
    progressText = formatMessage(messages["Hashing… {percent}%"], {
      percent: file.size > 0 ? Math.floor((state.bytesHashed / file.size) * 100) : 100,
    });
  }

  return (
    <IosListSection
      className="px-0"
      header={
        <span className="flex items-center justify-between gap-3">
          <span className="min-w-0 truncate">
            {file.name} · {formatBytes(file.size)}
          </span>
          <button type="button" className={iosChipButtonClassName} onClick={onRemove}>
            {messages.Remove}
          </button>
        </span>
      }
      footer={
        digests ? (
          <span className="flex flex-col gap-1">
            {expectedStatus ? (
              <ChecksumStatus matches={expectedStatus.matches} text={expectedStatus.text} />
            ) : null}
            {listStatus ? (
              <ChecksumStatus
                matches={listStatus === "match"}
                text={messages[listStatusLabels[listStatus]]}
              />
            ) : null}
          </span>
        ) : undefined
      }
    >
      {digests ? (
        <HashDigestRows
          digests={digests}
          format={settings.format}
          isHmac={isHmac}
          messages={messages}
        />
      ) : (
        <li className="flex min-h-11 items-center px-4 py-2.5" aria-live="polite">
          <Text
            as="span"
            className={
              (state?.failed ?? false)
                ? "text-ios-body text-ios-red"
                : "text-ios-body text-ios-secondary-label"
            }
          >
            {progressText}
          </Text>
        </li>
      )}
    </IosListSection>
  );
}
