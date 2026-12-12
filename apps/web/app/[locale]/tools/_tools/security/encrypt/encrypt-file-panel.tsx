"use client";
import type * as React from "react";

import { LockIcon } from "@workspace/icons/lock-icon";
import { Text } from "@workspace/ui/components/text";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { EncryptDirection } from "./encrypt";
import type { EncryptMessageKey } from "./encrypt-messages";

import { iosFilledButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosFileDropZone } from "../../../../../../components/ios/ios-file-drop-zone";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";
import { ToolFileButton } from "../../../../../../components/tools/tool-file-button";
import { downloadBlob } from "../../../../../../lib/download-blob";
import { getNumberFormat } from "../../../../../../lib/intl-cache";
import { getEncryptionErrorKey } from "./encryption-error-key";
import { decryptBlob, encryptBlob, maximumFileSize } from "./encryption-format";

interface EncryptFilePanelProps {
  readonly direction: EncryptDirection;
  readonly locale: string;
  readonly messages: ToolMessages<EncryptMessageKey>;
  readonly password: string;
  readonly ready: boolean;
}

const encryptedExtension = ".locked";

function formatFileSize(locale: string, bytes: number) {
  const units = [
    ["gigabyte", 1e9],
    ["megabyte", 1e6],
    ["kilobyte", 1e3],
  ] as const;
  for (const [unit, size] of units) {
    if (bytes >= size) {
      return getNumberFormat(locale, { style: "unit", unit, maximumFractionDigits: 1 }).format(
        bytes / size,
      );
    }
  }
  return getNumberFormat(locale, { style: "unit", unit: "byte" }).format(bytes);
}

function getOutputName(name: string, direction: EncryptDirection) {
  if (direction === "encrypt") return `${name}${encryptedExtension}`;
  return name.endsWith(encryptedExtension)
    ? name.slice(0, -encryptedExtension.length)
    : `${name}.decrypted`;
}

export function EncryptFilePanel({
  direction,
  locale,
  messages,
  password,
  ready,
}: EncryptFilePanelProps): React.JSX.Element {
  const [file, setFile] = useState<File | undefined>();
  const [progress, setProgress] = useState<number | undefined>();
  const [error, setError] = useState<EncryptMessageKey | undefined>();
  const tooLarge = file !== undefined && file.size > maximumFileSize;
  const isWorking = progress !== undefined;

  function chooseFile(nextFile: File | undefined) {
    setFile(nextFile);
    setError(undefined);
  }

  async function run() {
    if (!file) return;
    setProgress(0);
    setError(undefined);
    function reportProgress(processed: number, total: number) {
      setProgress(total === 0 ? 1 : processed / total);
    }
    try {
      const result =
        direction === "encrypt"
          ? await encryptBlob(file, password, { onProgress: reportProgress })
          : await decryptBlob(file, password, reportProgress);
      downloadBlob(result, getOutputName(file.name, direction));
    } catch (caught) {
      setError(getEncryptionErrorKey(caught));
    } finally {
      setProgress(undefined);
    }
  }

  let buttonLabel: string =
    direction === "encrypt" ? messages["Encrypt File"] : messages["Decrypt File"];
  if (isWorking)
    buttonLabel = direction === "encrypt" ? messages["Encrypting…"] : messages["Decrypting…"];

  return (
    <div className="flex flex-col gap-4">
      <ToolFileButton
        accept="*/*"
        label={messages["Choose File"]}
        className="h-12.5 justify-center text-ios-body"
        onFiles={function chooseFirstFile([chosen]) {
          chooseFile(chosen);
        }}
      />
      {file ? (
        <IosListSection
          className="px-0"
          footer={tooLarge ? undefined : messages["Files up to 2 GB can be processed."]}
        >
          <IosValueRow label={file.name} value={formatFileSize(locale, file.size)} />
        </IosListSection>
      ) : null}
      {tooLarge ? (
        <Text role="alert" className="px-5 text-ios-footnote text-ios-red">
          {messages["Files up to 2 GB can be processed."]}
        </Text>
      ) : null}
      {isWorking ? (
        <progress
          aria-label={buttonLabel}
          value={progress}
          max={1}
          className="h-1.5 w-full overflow-hidden rounded-full accent-ios-tint"
        />
      ) : null}
      <button
        type="button"
        className={iosFilledButtonClassName}
        disabled={!ready || !file || tooLarge || isWorking}
        onClick={function startRun() {
          void run();
        }}
      >
        <LockIcon aria-hidden="true" />
        {buttonLabel}
      </button>
      {error ? (
        <Text role="alert" className="px-5 text-ios-footnote text-ios-red">
          {messages[error]}
        </Text>
      ) : null}
      <IosFileDropZone
        label={messages["Drop a file to encrypt or decrypt it"]}
        onFiles={function chooseDroppedFile([dropped]) {
          chooseFile(dropped);
        }}
      />
    </div>
  );
}
