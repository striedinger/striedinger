"use client";

import { RefreshIcon } from "@workspace/icons/refresh-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { OtpAccount, OtpAlgorithm } from "./totp";
import type { TotpGeneratorMessageKey } from "./totp-generator-messages";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolFileButton } from "../../../../../../components/tools/tool-file-button";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { decodeImageFile } from "../../utilities/qr-scanner/decode-codes";
import { base32ToBytes } from "../shared/byte-encoding";
import { normalizeOtpSecret } from "./normalize-secret";
import { buildOtpAuthUri, createOtpSecret, otpAlgorithms, parseOtpAuthUri } from "./totp";
import { TotpCodeDisplay } from "./totp-code-display";
import { TotpSetupQr } from "./totp-setup-qr";
import { TotpVerifySection } from "./totp-verify-section";

interface TotpGeneratorProps {
  locale: string;
  messages: ToolMessages<TotpGeneratorMessageKey>;
}

type ImportError = "invalidLink" | "noCode";

const standardPeriods = ["30", "60"];

/** The standard refresh intervals, plus an imported link's own interval when it is another. */
function getPeriodOptions(period: number) {
  const current = String(period);
  return standardPeriods.includes(current) ? standardPeriods : [...standardPeriods, current];
}

export function TotpGenerator({ locale, messages }: TotpGeneratorProps) {
  const [account, setAccount] = useState<OtpAccount>({
    secret: "",
    issuer: "",
    account: "",
    algorithm: "SHA-1",
    digits: 6,
    period: 30,
  });
  const [link, setLink] = useState("");
  const [importError, setImportError] = useState<ImportError | undefined>();
  const secret = normalizeOtpSecret(account.secret);
  const isSecretValid = secret !== "" && base32ToBytes(secret) !== undefined;
  const settings = { algorithm: account.algorithm, digits: account.digits, period: account.period };

  function update(change: Partial<OtpAccount>) {
    setAccount({ ...account, ...change });
  }

  function importLink(uri: string) {
    const parsed = parseOtpAuthUri(uri);
    if (parsed) {
      setAccount(parsed);
      setLink("");
      setImportError(undefined);
    } else {
      setImportError("invalidLink");
    }
  }

  async function importImage(file: File) {
    try {
      const codes = await decodeImageFile(file);
      const setupCode = codes.find(function isSetupLink(code) {
        return parseOtpAuthUri(code.rawValue) !== undefined;
      });
      if (setupCode) importLink(setupCode.rawValue);
      else setImportError("noCode");
    } catch {
      setImportError("noCode");
    }
  }

  let secretFooter: string = messages["Enter a secret key or create a new one."];
  if (secret && !isSecretValid)
    secretFooter = messages["Use the Base32 secret, with letters A–Z and digits 2–7."];
  else if (isSecretValid)
    secretFooter =
      messages["The secret stays in this page’s memory and is forgotten when you close it."];

  return (
    <div className="grid gap-6 lg:grid-cols-2 lg:items-start lg:gap-5">
      <div className="flex min-w-0 flex-col gap-6">
        <IosListSection
          className="px-0"
          header={messages.Account}
          footer={
            <Text as="span" className={cn(secret && !isSecretValid && "text-ios-red")}>
              {secretFooter}
            </Text>
          }
        >
          <ToolTextInputRow
            label={messages["Secret key"]}
            monospace
            value={account.secret}
            onChange={function updateSecret(nextSecret) {
              update({ secret: nextSecret });
            }}
          />
          <ToolTextInputRow
            label={messages.Issuer}
            value={account.issuer}
            onChange={function updateIssuer(issuer) {
              update({ issuer });
            }}
          />
          <ToolTextInputRow
            label={messages["Account name"]}
            value={account.account}
            onChange={function updateAccountName(accountName) {
              update({ account: accountName });
            }}
          />
          <ToolSelectRow
            label={messages.Algorithm}
            value={account.algorithm}
            options={otpAlgorithms.map(function createOption(algorithm: OtpAlgorithm) {
              return { value: algorithm, label: algorithm };
            })}
            onChange={function updateAlgorithm(algorithm) {
              update({ algorithm });
            }}
          />
          <ToolSelectRow
            label={messages.Digits}
            value={account.digits === 8 ? "8" : "6"}
            options={[
              { value: "6", label: "6" },
              { value: "8", label: "8" },
            ]}
            onChange={function updateDigits(digits) {
              update({ digits: digits === "8" ? 8 : 6 });
            }}
          />
          <ToolSelectRow
            label={messages["Refresh interval"]}
            value={String(account.period)}
            options={getPeriodOptions(account.period).map(function createOption(period) {
              return { value: period, label: `${period} s` };
            })}
            onChange={function updatePeriod(period) {
              update({ period: Number(period) });
            }}
          />
        </IosListSection>
        <button
          type="button"
          className={cn(iosChipButtonClassName, "gap-1.5 self-center [&_svg]:size-4")}
          onClick={function createSecret() {
            update({ secret: createOtpSecret() });
          }}
        >
          <RefreshIcon aria-hidden="true" />
          {messages["New Secret"]}
        </button>
        <IosListSection
          className="px-0"
          header={messages.Import}
          footer={
            importError ? (
              <Text as="span" role="alert" className="text-ios-red">
                {importError === "invalidLink"
                  ? messages["This isn’t an authenticator setup link."]
                  : messages["No setup QR code was found in this image."]}
              </Text>
            ) : null
          }
        >
          <ToolTextInputRow
            label={messages["Setup link"]}
            placeholder={messages["Paste an otpauth:// link"]}
            monospace
            value={link}
            onChange={function updateLink(nextLink) {
              setLink(nextLink);
              if (nextLink.trim().toLowerCase().startsWith("otpauth://")) importLink(nextLink);
            }}
          />
        </IosListSection>
        <ToolFileButton
          accept="image/*"
          label={messages["Scan Setup QR Code"]}
          className="h-12.5 justify-center text-ios-body"
          onFiles={function scanChosenImage([file]) {
            if (file) void importImage(file);
          }}
        />
      </div>
      <div className="flex min-w-0 flex-col gap-6">
        {isSecretValid ? (
          <>
            <TotpCodeDisplay
              locale={locale}
              messages={messages}
              secret={secret}
              settings={settings}
            />
            <TotpVerifySection messages={messages} secret={secret} settings={settings} />
            <TotpSetupQr messages={messages} uri={buildOtpAuthUri({ ...account, secret })} />
          </>
        ) : null}
      </div>
    </div>
  );
}
