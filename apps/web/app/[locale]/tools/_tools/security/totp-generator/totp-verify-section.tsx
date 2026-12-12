"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { OtpSettings } from "./totp";
import type { TotpGeneratorMessageKey } from "./totp-generator-messages";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { base32ToBytes } from "../shared/byte-encoding";
import { verifyTotp } from "./totp";

interface TotpVerifySectionProps {
  readonly messages: ToolMessages<TotpGeneratorMessageKey>;
  readonly secret: string;
  readonly settings: OtpSettings;
}

interface VerifyOutcome {
  readonly code: string;
  readonly offset: number | undefined;
}

function getOutcomeKey(offset: number | undefined): TotpGeneratorMessageKey {
  if (offset === 0) return "The code is valid now.";
  if (offset === -1)
    return "The code matches the previous time step, which is allowed for clock drift.";
  if (offset === 1) return "The code matches the next time step, which is allowed for clock drift.";
  return "The code doesn’t match.";
}

export function TotpVerifySection({
  messages,
  secret,
  settings,
}: TotpVerifySectionProps): React.JSX.Element {
  const [code, setCode] = useState("");
  const [outcome, setOutcome] = useState<VerifyOutcome | undefined>();
  const visibleOutcome = outcome?.code === code ? outcome : undefined;

  async function checkCode() {
    const bytes = base32ToBytes(secret);
    if (!bytes) return;
    const offset = await verifyTotp(bytes, code, Date.now() / 1_000, settings);
    setOutcome({ code, offset });
  }

  return (
    <IosListSection
      className="px-0"
      header={messages.Verify}
      footer={
        visibleOutcome ? (
          <Text
            as="span"
            aria-live="polite"
            aria-atomic="true"
            className={cn(visibleOutcome.offset === undefined ? "text-ios-red" : "text-ios-green")}
          >
            {messages[getOutcomeKey(visibleOutcome.offset)]}
          </Text>
        ) : null
      }
    >
      <ToolTextInputRow
        label={messages["Code to verify"]}
        monospace
        value={code}
        onChange={setCode}
      />
      <li className="flex justify-end px-4 py-2">
        <button
          type="button"
          className={iosChipButtonClassName}
          disabled={code.replaceAll(/\s/gu, "").length !== settings.digits}
          onClick={function startCheck() {
            void checkCode();
          }}
        >
          {messages["Check Code"]}
        </button>
      </li>
    </IosListSection>
  );
}
