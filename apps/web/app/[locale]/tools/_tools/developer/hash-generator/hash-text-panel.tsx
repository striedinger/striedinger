"use client";

import { useEffect, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { HashSettings } from "./hash-generator";
import type { HashGeneratorMessageKey } from "./hash-generator-messages";
import type { HashDigests } from "./hash-stream";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";
import { useDebouncedValue } from "../../../../../../lib/tools/use-debounced-value";
import { ChecksumStatus } from "./checksum-status";
import { describeChecksumMatch } from "./describe-checksum-match";
import { hashAlgorithms } from "./hash-algorithms";
import { HashDigestRows } from "./hash-digest-rows";

interface HashTextPanelProps {
  messages: ToolMessages<HashGeneratorMessageKey>;
  settings: HashSettings;
}

const textEncoder = new TextEncoder();

/** Hashes typed text with every algorithm as it changes. */
export function HashTextPanel({ messages, settings }: HashTextPanelProps) {
  const [input, setInput] = useState("");
  const [digests, setDigests] = useState<HashDigests>({});
  const debouncedInput = useDebouncedValue(input, 150);
  const { hmacKey } = settings;
  const status = describeChecksumMatch(settings.expected, digests, messages);

  useEffect(
    function hashText() {
      let isCurrent = true;
      import("./hash-stream")
        .then(function hashWithAlgorithms({ hashBytes }) {
          return hashBytes(
            textEncoder.encode(debouncedInput),
            hashAlgorithms,
            hmacKey === null ? null : textEncoder.encode(hmacKey),
          );
        })
        .then(function showDigests(nextDigests) {
          if (isCurrent) setDigests(nextDigests);
          return undefined;
        })
        .catch(function clearDigests() {
          if (isCurrent) setDigests({});
        });
      return function ignoreStaleDigests() {
        isCurrent = false;
      };
    },
    [debouncedInput, hmacKey],
  );

  return (
    <>
      <ToolTextPane
        heading={messages.Input}
        value={input}
        placeholder={messages["Type or paste text to hash"]}
        onChange={setInput}
      />
      <IosListSection
        className="px-0"
        header={messages.Results}
        footer={
          status ? (
            <ChecksumStatus matches={status.matches} text={status.text} />
          ) : (
            messages["Everything runs on this device. Nothing is uploaded."]
          )
        }
      >
        <HashDigestRows
          digests={digests}
          format={settings.format}
          isHmac={hmacKey !== null}
          messages={messages}
        />
      </IosListSection>
    </>
  );
}
