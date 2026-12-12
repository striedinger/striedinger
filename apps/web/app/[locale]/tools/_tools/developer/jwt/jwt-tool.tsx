"use client";
import type * as React from "react";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { JwtMessageKey } from "./jwt-messages";

import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { JwtDecoder } from "./jwt-decoder";
import { JwtSigner } from "./jwt-signer";

interface JwtToolProps {
  readonly locale: string;
  readonly messages: ToolMessages<JwtMessageKey>;
}

export interface JwtVerifyInput {
  readonly key: string;
  readonly secretIsBase64: boolean;
  readonly token: string;
}

export function JwtTool({ locale, messages }: JwtToolProps): React.JSX.Element {
  const [mode, setMode] = useState<"decode" | "sign">("decode");
  const [verifyInput, setVerifyInput] = useState<JwtVerifyInput>({
    key: "",
    secretIsBase64: false,
    token: "",
  });

  return (
    <>
      <IosSegmentedControl
        label={messages.Mode}
        value={mode}
        options={[
          { value: "decode", label: messages.Decode },
          { value: "sign", label: messages.Sign },
        ]}
        onChange={setMode}
      />
      <div className={mode === "decode" ? "contents" : "hidden"}>
        <JwtDecoder
          input={verifyInput}
          locale={locale}
          messages={messages}
          onChange={setVerifyInput}
        />
      </div>
      <div className={mode === "sign" ? "contents" : "hidden"}>
        <JwtSigner
          messages={messages}
          onVerify={function openDecoder(nextInput) {
            setVerifyInput(nextInput);
            setMode("decode");
          }}
        />
      </div>
    </>
  );
}
