"use client";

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
  messages: ToolMessages<TotpGeneratorMessageKey>;
  secret: string;
  settings: OtpSettings;
}

interface VerifyOutcome {
  code: string;
  offset: number | undefined;
}

function getOutcomeKey(offset: number | undefined): TotpGeneratorMessageKey {
  if (offset === 0) return "The code is valid now.";
  if (offset === -1)
    return "The code matches the previous time step, which is allowed for clock drift.";
  if (offset === 1) return "The code matches the next time step, which is allowed for clock drift.";
  return "The code doesn’t match.";
}

/** Checks a code someone typed against the current step and one step on either side. */
export function TotpVerifySection({ messages, secret, settings }: TotpVerifySectionProps) {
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
            role="status"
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
          disabled={code.replaceAll(/\s/g, "").length !== settings.digits}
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
