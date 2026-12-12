"use client";
import type * as React from "react";

import { FileUpIcon } from "@workspace/icons/file-up-icon";
import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useRef, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { HashSettings } from "./hash-generator";
import type { HashGeneratorMessageKey } from "./hash-generator-messages";
import type { HashDigests } from "./hash-stream";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { ToolFileButton } from "../../../../../../components/tools/tool-file-button";
import { ToolFilePicker } from "../../../../../../components/tools/tool-file-picker";
import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";
import { processBatch } from "../../../../../../lib/batch";
import { useDebouncedValue } from "../../../../../../lib/tools/use-debounced-value";
import {
  hashAlgorithmLabels,
  hashAlgorithms,
  parseChecksumList,
  type HashAlgorithm,
} from "./hash-algorithms";
import { HashFileCard } from "./hash-file-card";
import { runHashJob } from "./hash-job";

interface HashFilesPanelProps {
  readonly messages: ToolMessages<HashGeneratorMessageKey>;
  readonly settings: HashSettings;
}

interface ChosenFile {
  readonly file: File;
  readonly id: number;
}

export interface FileHashState {
  readonly bytesHashed: number;
  readonly digests: HashDigests | null;
  readonly failed: boolean;
}

interface HashJob {
  readonly controller: AbortController;
  isSettled: boolean;
  readonly promise: Promise<HashDigests>;
}

const textEncoder = new TextEncoder();
let nextFileId = 0;

export function HashFilesPanel({ messages, settings }: HashFilesPanelProps): React.JSX.Element {
  const [files, setFiles] = useState<ChosenFile[]>([]);
  const [algorithms, setAlgorithms] = useState<readonly HashAlgorithm[]>([
    "md5",
    "sha1",
    "sha256",
    "sha512",
  ]);
  const [checksumList, setChecksumList] = useState("");
  const [states, setStates] = useState<Readonly<Record<string, FileHashState>>>({});
  const jobsRef = useRef(new Map<string, HashJob>());
  const debouncedKey = useDebouncedValue(settings.hmacKey, 400);
  const settingsKey = JSON.stringify([algorithms, debouncedKey]);
  const listEntries = parseChecksumList(checksumList);

  useEffect(function stopJobsWhenHidden() {
    const jobs = jobsRef.current;
    return function abortUnsettledJobs() {
      for (const [key, job] of jobs) {
        if (job.isSettled) continue;
        job.controller.abort();
        jobs.delete(key);
      }
    };
  }, []);

  useEffect(
    function hashFilesInOrder() {
      const jobs = jobsRef.current;
      const currentKeys = new Set(
        files.map(function toJobKey({ id }) {
          return `${id}|${settingsKey}`;
        }),
      );
      for (const [key, job] of jobs) {
        if (!currentKeys.has(key)) {
          job.controller.abort();
          jobs.delete(key);
        }
      }
      let isCurrent = true;
      const hmacKey = debouncedKey === null ? null : textEncoder.encode(debouncedKey);

      function updateState<StateType extends FileHashState>(
        key: string,
        state: Readonly<StateType>,
      ) {
        setStates(function mergeState<CurrentType extends Record<string, FileHashState>>(
          current: Readonly<CurrentType>,
        ) {
          return { ...current, [key]: state };
        });
      }

      function startJob(key: string, file: File, selected: readonly HashAlgorithm[]) {
        const controller = new AbortController();
        const promise = runHashJob(
          { algorithms: selected, file, hmacKey },
          function reportProgress(bytesHashed) {
            updateState(key, { bytesHashed, digests: null, failed: false });
          },
          controller.signal,
        );
        const job: HashJob = { controller, isSettled: false, promise };
        jobs.set(key, job);
        return job;
      }

      async function hashQueue(selected: readonly HashAlgorithm[]) {
        for await (const { file, id } of processBatch(files)) {
          if (!isCurrent) return;
          const key = `${id}|${settingsKey}`;
          const job = jobs.get(key) ?? startJob(key, file, selected);
          try {
            const digests = await job.promise;
            job.isSettled = true;
            updateState(key, { bytesHashed: file.size, digests, failed: false });
          } catch {
            if (!job.controller.signal.aborted) {
              job.isSettled = true;
              updateState(key, { bytesHashed: 0, digests: null, failed: true });
            }
          }
        }
      }

      void hashQueue(algorithms);
      return function stopStartingJobs() {
        isCurrent = false;
      };
    },
    [files, algorithms, debouncedKey, settingsKey],
  );

  function addFiles(newFiles: readonly File[]) {
    setFiles(function appendFiles<Item extends ChosenFile>(current: readonly Readonly<Item>[]) {
      return [
        ...current,
        ...newFiles.map(function identifyFile(file) {
          nextFileId += 1;
          return { file, id: nextFileId };
        }),
      ];
    });
  }

  function removeFile(id: number) {
    for (const [key, job] of jobsRef.current) {
      if (key.startsWith(`${id}|`)) {
        job.controller.abort();
        jobsRef.current.delete(key);
      }
    }
    setFiles(function withoutFile<Item extends ChosenFile>(current: readonly Readonly<Item>[]) {
      return current.filter(function keepFile(entry) {
        return entry.id !== id;
      });
    });
  }

  function toggleAlgorithm(algorithm: HashAlgorithm) {
    setAlgorithms(function toggle(
      current: readonly (
        | "md5"
        | "sha1"
        | "sha224"
        | "sha256"
        | "sha384"
        | "sha512"
        | "sha3-256"
        | "sha3-512"
        | "blake2b"
        | "blake3"
        | "crc32"
      )[],
    ) {
      if (current.includes(algorithm)) {
        return current.length > 1
          ? current.filter(function keepOther(other) {
              return other !== algorithm;
            })
          : current;
      }
      return hashAlgorithms.filter(function isSelected(candidate) {
        return candidate === algorithm || current.includes(candidate);
      });
    });
  }

  return (
    <>
      <section aria-label={messages.Algorithms} className="flex flex-wrap gap-2 px-1">
        {hashAlgorithms.map(function renderAlgorithm(algorithm) {
          const isSelected = algorithms.includes(algorithm);
          return (
            <button
              key={algorithm}
              type="button"
              aria-pressed={isSelected}
              className={cn(iosChipButtonClassName, isSelected && "bg-ios-tint text-white")}
              onClick={function selectAlgorithm() {
                toggleAlgorithm(algorithm);
              }}
            >
              {hashAlgorithmLabels[algorithm]}
            </button>
          );
        })}
      </section>
      {files.length === 0 ? (
        <ToolFilePicker
          accept="*/*"
          multiple
          icon={<FileUpIcon />}
          labels={{
            choose: messages["Choose Files"],
            title: messages["Hash Files"],
            description:
              messages[
                "Compute and verify checksums of files of any size, read in slices on this device."
              ],
            drop: messages["Drop files to add them"],
            note: messages["Your files stay on this device."],
          }}
          onFiles={addFiles}
        />
      ) : (
        <>
          <div className="flex justify-end gap-2 px-1">
            <ToolFileButton accept="*/*" multiple label={messages["Add More"]} onFiles={addFiles} />
            <button
              type="button"
              className={iosChipButtonClassName}
              onClick={function clearFiles() {
                for (const job of jobsRef.current.values()) job.controller.abort();
                jobsRef.current.clear();
                setFiles([]);
                setStates({});
              }}
            >
              {messages.Clear}
            </button>
          </div>
          {files.map(function renderFile({ file, id }) {
            return (
              <HashFileCard
                key={id}
                file={file}
                state={states[`${id}|${settingsKey}`] ?? null}
                settings={settings}
                isHmac={debouncedKey !== null}
                listEntries={checksumList.trim() ? listEntries : null}
                messages={messages}
                onRemove={function removeThisFile() {
                  removeFile(id);
                }}
              />
            );
          })}
        </>
      )}
      <ToolTextPane
        heading={messages["Checksum list"]}
        value={checksumList}
        monospace
        size="sm"
        placeholder="e3b0c44298fc1c149afbf4c8996fb924…  file.iso"
        footer={
          messages[
            "Paste the contents of a SHA256SUMS or similar file to verify every file by name."
          ]
        }
        onChange={setChecksumList}
      />
    </>
  );
}
