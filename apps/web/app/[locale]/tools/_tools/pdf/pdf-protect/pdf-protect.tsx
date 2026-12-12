"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { PdfOutput } from "../documents-shared/pdf-output";
import type { PdfSource } from "../documents-shared/read-pdf-source";
import type { PdfPermissions, PrintPermission } from "./encryption-arguments";
import type { PdfProtectMessageKey } from "./pdf-protect-messages";

import { iosFilledButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosFloatingActionBar } from "../../../../../../components/ios/ios-floating-action-bar";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { createPdfOutput, downloadPdfOutput } from "../documents-shared/pdf-output";
import { PdfResultSection } from "../documents-shared/pdf-result-section";
import { PdfSourceSection } from "../documents-shared/pdf-source-section";
import { usePdfSource } from "../documents-shared/use-pdf-source";
import { allPermissions } from "./encryption-arguments";

type ProtectMode = "protect" | "change" | "restrict";

interface PdfProtectProps {
  readonly messages: ToolMessages<PdfProtectMessageKey>;
}

type PermissionSwitch = Exclude<keyof PdfPermissions, "printing">;

const permissionSwitches = [
  ["copying", "Copy Text and Images"],
  ["modifying", "Edit Content"],
  ["annotating", "Add Comments"],
  ["formFilling", "Fill Forms"],
  ["assembly", "Insert, Rotate, and Delete Pages"],
] as const satisfies readonly (readonly [PermissionSwitch, PdfProtectMessageKey])[];

export function PdfProtect({ messages }: PdfProtectProps): React.JSX.Element {
  const pdf = usePdfSource();
  const [mode, setMode] = useState<ProtectMode>("protect");
  const [userPassword, setUserPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [ownerPassword, setOwnerPassword] = useState("");
  const [permissions, setPermissions] = useState<PdfPermissions>(allPermissions);
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<{
    readonly output: PdfOutput;
    readonly source: PdfSource;
  }>();
  const source = pdf.source;
  const output = result && result.source === source ? result.output : undefined;

  const needsUserPassword = mode !== "restrict";
  const validationError = needsUserPassword
    ? userPassword
      ? userPassword === confirmation
        ? ownerPassword && ownerPassword === userPassword
          ? messages["Use an owner password that differs from the open password."]
          : ""
        : messages["The passwords do not match."]
      : messages["Enter a password."]
    : ownerPassword
      ? ownerPassword === confirmation
        ? ""
        : messages["The passwords do not match."]
      : messages["Enter a password."];
  const hasTypedConfirmation = confirmation.length > 0;

  function changeMode(nextMode: ProtectMode) {
    setMode(nextMode);
    setUserPassword("");
    setOwnerPassword("");
    setConfirmation("");
    setResult(undefined);
    setError("");
  }

  function updatePermission(key: PermissionSwitch, allowed: boolean) {
    setPermissions(function applyPermission(previous) {
      return { ...previous, [key]: allowed };
    });
    setResult(undefined);
  }

  async function encrypt() {
    if (!source || validationError || isProcessing) return;
    setIsProcessing(true);
    setError("");
    setResult(undefined);
    try {
      const [{ runQpdf }, { createEncryptionArguments, createRandomPassword }] = await Promise.all([
        import("../documents-shared/run-qpdf"),
        import("./encryption-arguments"),
      ]);
      const owner = ownerPassword || createRandomPassword();
      const bytes = await runQpdf(
        source.bytes,
        createEncryptionArguments(needsUserPassword ? userPassword : "", owner, permissions),
      );
      setResult({
        output: createPdfOutput(
          bytes,
          source.file.name,
          mode === "restrict" ? "restricted" : "protected",
        ),
        source,
      });
    } catch {
      setError(messages["Something went wrong. Try again."]);
    } finally {
      setIsProcessing(false);
    }
  }

  const modeFooter =
    mode === "protect"
      ? messages[
          "Anyone who opens the PDF needs the open password. Without an owner password, a random one is created, so the permissions cannot be changed later."
        ]
      : mode === "change"
        ? (source?.wasEncrypted ?? false)
          ? messages["The PDF was opened with its current password. Choose the new one."]
          : messages["This PDF has no password yet. It will be protected with the new one."]
        : messages[
            "Anyone can open the PDF, but only the owner password lifts these restrictions."
          ];
  const actionLabel =
    mode === "protect"
      ? messages["Protect PDF"]
      : mode === "change"
        ? messages["Change Password"]
        : messages["Restrict PDF"];

  return (
    <div className="flex flex-col gap-6 pb-24">
      <PdfSourceSection messages={messages} pdf={pdf} disabled={isProcessing} />
      {source ? (
        <>
          <IosSegmentedControl
            label={messages.Mode}
            value={mode}
            options={[
              { value: "protect", label: messages.Protect },
              { value: "change", label: messages["Change Password"] },
              { value: "restrict", label: messages.Restrict },
            ]}
            onChange={changeMode}
          />
          <IosListSection
            className="px-0"
            footer={
              hasTypedConfirmation && validationError ? (
                <span role="alert" className="text-ios-red">
                  {validationError}
                </span>
              ) : (
                modeFooter
              )
            }
          >
            {needsUserPassword ? (
              <ToolTextInputRow
                label={mode === "change" ? messages["New Password"] : messages["Open Password"]}
                type="password"
                value={userPassword}
                onChange={function changeUserPassword(value) {
                  setUserPassword(value);
                  setResult(undefined);
                }}
              />
            ) : (
              <ToolTextInputRow
                label={messages["Owner Password"]}
                type="password"
                value={ownerPassword}
                onChange={function changeOwnerPassword(value) {
                  setOwnerPassword(value);
                  setResult(undefined);
                }}
              />
            )}
            <ToolTextInputRow
              label={messages["Confirm Password"]}
              type="password"
              value={confirmation}
              onChange={function changeConfirmation(value) {
                setConfirmation(value);
                setResult(undefined);
              }}
            />
            {needsUserPassword ? (
              <ToolTextInputRow
                label={messages["Owner Password"]}
                type="password"
                placeholder={messages.Optional}
                value={ownerPassword}
                onChange={function changeOwnerPassword(value) {
                  setOwnerPassword(value);
                  setResult(undefined);
                }}
              />
            ) : null}
          </IosListSection>
          <IosListSection
            className="px-0"
            header={messages.Permissions}
            footer={
              messages[
                "Screen readers can always read the text, as AES-256 requires. Restrictions rely on the PDF reader honoring them."
              ]
            }
          >
            <ToolSelectRow<PrintPermission>
              label={messages.Printing}
              value={permissions.printing}
              options={[
                { value: "full", label: messages["High Resolution"] },
                { value: "low", label: messages["Low Resolution"] },
                { value: "none", label: messages["Not Allowed"] },
              ]}
              onChange={function changePrinting(printing) {
                setPermissions(function applyPrinting(previous) {
                  return { ...previous, printing };
                });
                setResult(undefined);
              }}
            />
            {permissionSwitches.map(function renderPermission([key, label]) {
              return (
                <IosSwitchRow
                  key={key}
                  label={messages[label]}
                  checked={permissions[key]}
                  onCheckedChange={function togglePermission(allowed) {
                    updatePermission(key, allowed);
                  }}
                />
              );
            })}
          </IosListSection>
          {error ? (
            <Text role="alert" className="px-5 text-ios-footnote text-ios-red">
              {error}
            </Text>
          ) : null}
          {output ? (
            <PdfResultSection
              heading={messages.Result}
              downloadLabel={messages.Download}
              name={output.name}
              size={output.blob.size}
              footer={messages["Encrypted with AES-256. Passwords are never stored."]}
              onDownload={function download() {
                downloadPdfOutput(output);
              }}
            />
          ) : null}
          <IosFloatingActionBar>
            <button
              type="button"
              disabled={Boolean(validationError) || isProcessing}
              className={cn(iosFilledButtonClassName, "pointer-events-auto w-full max-w-sm")}
              onClick={function startEncrypting() {
                void encrypt();
              }}
            >
              {isProcessing ? messages["Processing…"] : actionLabel}
            </button>
          </IosFloatingActionBar>
        </>
      ) : null}
    </div>
  );
}
