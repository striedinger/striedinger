"use client";
import type * as React from "react";

import { useEffect, useRef, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { FileInspectorMessageKey } from "./file-inspector-messages";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolCopyValueRow } from "../../../../../../components/tools/tool-copy-value-row";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { hashFile, type FileHashes } from "./hash-file";

interface FileHashSectionProps {
  readonly file: File;
  readonly messages: ToolMessages<FileInspectorMessageKey>;
}

export function FileHashSection({ file, messages }: FileHashSectionProps): React.JSX.Element {
  const [hashes, setHashes] = useState<FileHashes | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const hashingRef = useRef<AbortController | null>(null);

  useEffect(function stopHashingOnUnmount() {
    return function stopHashing() {
      hashingRef.current?.abort();
    };
  }, []);

  async function calculate() {
    const controller = new AbortController();
    hashingRef.current = controller;
    setFailed(false);
    setProgress(0);
    try {
      setHashes(await hashFile(file, setProgress, controller.signal));
    } catch {
      if (!controller.signal.aborted) setFailed(true);
    } finally {
      setProgress(null);
    }
  }

  return (
    <IosListSection
      className="px-0"
      header={messages.Hashes}
      footer={
        failed ? (
          <span className="text-ios-red">{messages["This file could not be read."]}</span>
        ) : null
      }
    >
      {hashes ? (
        (["CRC32", "MD5", "SHA-1", "SHA-256"] as const).map(function renderHash(algorithm) {
          return (
            <ToolCopyValueRow
              key={algorithm}
              label={algorithm}
              value={hashes[algorithm]}
              monospace
              copyLabel={messages.Copy}
              copiedLabel={messages.Copied}
            />
          );
        })
      ) : (
        <li className="flex min-h-11 items-center px-4 py-2.5">
          <button
            type="button"
            disabled={progress !== null}
            className={iosChipButtonClassName}
            onClick={function startHashing() {
              void calculate();
            }}
          >
            <span aria-live="polite">
              {progress === null
                ? messages["Calculate Hashes"]
                : formatMessage(messages["Hashing… {percent}%"], {
                    percent: Math.round(progress * 100),
                  })}
            </span>
          </button>
        </li>
      )}
    </IosListSection>
  );
}
