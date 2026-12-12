"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { ChmodCalculatorMessageKey } from "./chmod-calculator-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";
import { ToolCopyValueRow } from "../../../../../../components/tools/tool-copy-value-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { EditableValueRow } from "../web-shared/editable-value-row";
import {
  applyUmask,
  getSpecialMask,
  hasBit,
  isWorldWritable,
  parseOctal,
  parseSymbolic,
  quoteShellPath,
  specialBits,
  toggleBit,
  toOctal,
  toSymbolic,
  toSymbolicClauses,
} from "./chmod";
import { PermissionGrid } from "./permission-grid";

interface ChmodCalculatorProps {
  readonly messages: ToolMessages<ChmodCalculatorMessageKey>;
}

const presets = [
  {
    mode: 0o644,
    descriptionKey: "Owner reads and writes; everyone else reads. Typical for files.",
  },
  {
    mode: 0o755,
    descriptionKey:
      "Owner has full access; everyone else reads and runs. Typical for programs and folders.",
  },
  { mode: 0o600, descriptionKey: "Only the owner reads and writes. For private files." },
  { mode: 0o700, descriptionKey: "Only the owner has access. For private folders and scripts." },
  { mode: 0o400, descriptionKey: "Only the owner can read. For keys and secrets." },
  {
    mode: 0o664,
    descriptionKey: "Owner and group read and write; others read. For shared project files.",
  },
  { mode: 0o777, descriptionKey: "Everyone can read, write, and run. Avoid this." },
] as const satisfies readonly {
  readonly descriptionKey: ChmodCalculatorMessageKey;
  readonly mode: number;
}[];

type EditedField = "octal" | "symbolic" | "umask";

export function ChmodCalculator({ messages }: ChmodCalculatorProps): React.JSX.Element {
  const [mode, setMode] = useState(0o644);
  const [umask, setUmask] = useState(0o022);
  const [editing, setEditing] = useState<
    { readonly field: EditedField; readonly text: string } | undefined
  >();
  const [path, setPath] = useState("file.txt");
  const [isRecursive, setIsRecursive] = useState(false);

  function editField(field: EditedField, text: string) {
    setEditing({ field, text });
    if (field === "umask") {
      const parsed = parseOctal(text);
      if (parsed !== undefined && parsed <= 0o777) setUmask(parsed);
      return;
    }
    const parsed = field === "octal" ? parseOctal(text) : parseSymbolic(text);
    if (parsed !== undefined) setMode(parsed);
  }

  function getFieldText(field: EditedField, computed: string) {
    return editing?.field === field ? editing.text : computed;
  }

  function isFieldInvalid(field: EditedField) {
    if (editing?.field !== field || !editing.text.trim()) return false;
    if (field === "octal") return parseOctal(editing.text) === undefined;
    if (field === "symbolic") return parseSymbolic(editing.text) === undefined;
    const parsed = parseOctal(editing.text);
    return parsed === undefined || parsed > 0o777;
  }

  function changeMode(nextMode: number) {
    setEditing(undefined);
    setMode(nextMode);
  }

  const target = quoteShellPath(path.trim() || "file");
  const flag = isRecursive ? "-R " : "";
  const umaskDefaults = applyUmask(umask);
  const isOctalInvalid = isFieldInvalid("octal") || isFieldInvalid("symbolic");

  return (
    <>
      <PermissionGrid
        label={messages.Permissions}
        mode={mode}
        classLabels={{ owner: messages.Owner, group: messages.Group, others: messages.Others }}
        bitLabels={{ read: messages.Read, write: messages.Write, execute: messages.Execute }}
        onChange={changeMode}
      />
      <IosListSection
        className="px-0"
        header={messages["Special bits"]}
        footer={
          messages[
            "Setuid runs a program as its owner, setgid as its group, and the sticky bit lets only owners delete files in a shared folder."
          ]
        }
      >
        {specialBits.map(function renderSpecialBit(bit) {
          const labels = {
            setuid: messages.Setuid,
            setgid: messages.Setgid,
            sticky: messages.Sticky,
          };
          return (
            <IosSwitchRow
              key={bit}
              label={labels[bit]}
              checked={hasBit(mode, getSpecialMask(bit))}
              onCheckedChange={function toggleSpecial() {
                changeMode(toggleBit(mode, getSpecialMask(bit)));
              }}
            />
          );
        })}
      </IosListSection>
      <IosListSection
        className="px-0"
        footer={
          isOctalInvalid ? (
            <span role="alert" className="text-ios-red">
              {messages["Not a valid mode."]}
            </span>
          ) : isWorldWritable(mode) ? (
            <span className="text-ios-orange">
              {messages["Anyone on the system can change this file."]}
            </span>
          ) : undefined
        }
      >
        <EditableValueRow
          label={messages.Octal}
          value={getFieldText("octal", toOctal(mode))}
          invalid={isFieldInvalid("octal")}
          copyLabel={messages.Copy}
          copiedLabel={messages.Copied}
          onChange={function updateOctal(text) {
            editField("octal", text);
          }}
        />
        <EditableValueRow
          label={messages.Symbolic}
          value={getFieldText("symbolic", toSymbolic(mode))}
          invalid={isFieldInvalid("symbolic")}
          copyLabel={messages.Copy}
          copiedLabel={messages.Copied}
          onChange={function updateSymbolic(text) {
            editField("symbolic", text);
          }}
        />
      </IosListSection>
      <IosListSection className="px-0" header={messages.Command}>
        <ToolTextInputRow
          label={messages["File or folder"]}
          value={path}
          monospace
          onChange={setPath}
        />
        <IosSwitchRow
          label={messages["Apply to folder contents (-R)"]}
          checked={isRecursive}
          onCheckedChange={setIsRecursive}
        />
        <ToolCopyValueRow
          label={messages["Octal command"]}
          value={`chmod ${flag}${toOctal(mode)} ${target}`}
          monospace
          copyLabel={messages.Copy}
          copiedLabel={messages.Copied}
        />
        <ToolCopyValueRow
          label={messages["Symbolic command"]}
          value={`chmod ${flag}${toSymbolicClauses(mode)} ${target}`}
          monospace
          copyLabel={messages.Copy}
          copiedLabel={messages.Copied}
        />
      </IosListSection>
      <IosListSection className="px-0" header={messages.Presets}>
        {presets.map(function renderPreset(preset) {
          const isSelected = preset.mode === mode;
          return (
            <li
              key={preset.mode}
              className="relative not-last:after:absolute not-last:after:right-0 not-last:after:bottom-0 not-last:after:left-4 not-last:after:h-px not-last:after:scale-y-50 not-last:after:bg-ios-separator"
            >
              <button
                type="button"
                aria-pressed={isSelected}
                className="flex min-h-11 w-full items-center gap-4 px-4 py-2.5 text-left outline-none select-none focus-visible:bg-ios-fill active:bg-ios-grouped-cell-pressed"
                onClick={function applyPreset() {
                  changeMode(preset.mode);
                }}
              >
                <Text
                  as="span"
                  family="mono"
                  className={cn(
                    "w-10 shrink-0 text-ios-body font-semibold",
                    preset.mode === 0o777 ? "text-ios-orange" : "text-ios-tint",
                  )}
                >
                  {toOctal(preset.mode)}
                </Text>
                <Text as="span" className="min-w-0 flex-1 text-ios-subheadline text-ios-label">
                  {messages[preset.descriptionKey]}
                </Text>
                {isSelected ? (
                  <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-ios-tint" />
                ) : null}
              </button>
            </li>
          );
        })}
      </IosListSection>
      <IosListSection
        className="px-0"
        header={messages.Umask}
        footer={
          messages[
            "The umask removes permissions from the defaults: 666 for files and 777 for folders."
          ]
        }
      >
        <EditableValueRow
          label={messages.Umask}
          value={getFieldText("umask", toOctal(umask))}
          invalid={isFieldInvalid("umask")}
          copyLabel={messages.Copy}
          copiedLabel={messages.Copied}
          onChange={function updateUmask(text) {
            editField("umask", text);
          }}
        />
        <IosValueRow
          label={messages["New files"]}
          value={`${toOctal(umaskDefaults.file)} · ${toSymbolic(umaskDefaults.file)}`}
          monospaceValue
        />
        <IosValueRow
          label={messages["New folders"]}
          value={`${toOctal(umaskDefaults.directory)} · ${toSymbolic(umaskDefaults.directory)}`}
          monospaceValue
        />
      </IosListSection>
      <Text className="px-5 text-ios-footnote text-ios-secondary-label">
        {messages["Everything runs on this device. Nothing is uploaded."]}
      </Text>
    </>
  );
}
