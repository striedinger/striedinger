"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { useEffect, useId, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { JwtDecodeError } from "./jwt-codec";
import type { JwtMessageKey } from "./jwt-messages";
import type { JwtVerification } from "./jwt-sign";
import type { JwtVerifyInput } from "./jwt-tool";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolCopyButton } from "../../../../../../components/tools/tool-copy-button";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";
import { consumeResult } from "../../../../../../lib/consume-result";
import { useDebouncedValue } from "../../../../../../lib/tools/use-debounced-value";
import { JwtClaims } from "./jwt-claims";
import { decodeJwt } from "./jwt-codec";
import { verifyJwt } from "./jwt-sign";
import { JwtStatusBadge } from "./jwt-status-badge";

interface JwtDecoderProps {
  readonly input: JwtVerifyInput;
  readonly locale: string;
  readonly messages: ToolMessages<JwtMessageKey>;
  readonly onChange: (input: JwtVerifyInput) => void;
}

const decodeErrorMessages = {
  "part-count": "A JWT has three parts separated by dots.",
  encrypted: "This is an encrypted token (JWE); it cannot be read without its key.",
  "header-base64": "The header is not valid Base64url.",
  "header-json": "The header is not valid JSON.",
  "payload-base64": "The payload is not valid Base64url.",
  "payload-json": "The payload is not valid JSON.",
  "signature-base64": "The signature is not valid Base64url.",
} as const satisfies Record<JwtDecodeError, JwtMessageKey>;

type VerificationState = {
  readonly request: string;
  readonly result: JwtVerification | "key-error";
};

export function JwtDecoder({
  input,
  locale,
  messages,
  onChange,
}: JwtDecoderProps): React.JSX.Element {
  const [verification, setVerification] = useState<VerificationState | null>(null);
  const keyInputId = useId();
  const debouncedInput = useDebouncedValue(input, 200);
  const decoded = input.token.trim() ? decodeJwt(input.token) : null;
  const algorithm =
    decoded?.ok === true && typeof decoded.token.header["alg"] === "string"
      ? decoded.token.header["alg"]
      : "";
  const isHmac = algorithm.startsWith("HS");
  const verificationRequest = JSON.stringify(debouncedInput);
  const canVerify = debouncedInput.token.trim() !== "" && debouncedInput.key.trim() !== "";
  const result =
    canVerify && verification?.request === verificationRequest ? verification.result : null;
  const headerJson = decoded?.ok === true ? JSON.stringify(decoded.token.header, null, 2) : "";
  const payloadJson = decoded?.ok === true ? JSON.stringify(decoded.token.payload, null, 2) : "";

  useEffect(
    function verifySignature(): (() => void) | undefined {
      if (!canVerify) return undefined;
      let isCurrent = true;
      const { key, secretIsBase64, token } = debouncedInput;
      consumeResult(verifyJwt(token, key, secretIsBase64), function showResult(nextResult) {
        if (isCurrent) setVerification({ request: verificationRequest, result: nextResult });
      }).catch(function showKeyError() {
        if (isCurrent) setVerification({ request: verificationRequest, result: "key-error" });
      });
      return function ignoreStaleResult() {
        isCurrent = false;
      };
    },
    [canVerify, verificationRequest, debouncedInput],
  );

  return (
    <>
      <ToolTextPane
        heading={messages.Token}
        value={input.token}
        monospace
        size="sm"
        invalid={decoded?.ok === false}
        placeholder={messages["Paste a JWT"]}
        onChange={function updateToken(token) {
          onChange({ ...input, token });
        }}
        footer={
          decoded && !decoded.ok ? (
            <Text role="alert" className="text-ios-footnote text-ios-red">
              {messages[decodeErrorMessages[decoded.error]]}
            </Text>
          ) : (
            <Text className="text-ios-footnote text-ios-secondary-label">
              {messages["Tokens and keys never leave this device."]}
            </Text>
          )
        }
      />
      {decoded?.ok === true ? (
        <>
          <div className="grid gap-6 lg:grid-cols-2 lg:gap-5">
            <ToolTextPane
              heading={messages.Header}
              value={headerJson}
              monospace
              size="sm"
              action={
                <ToolCopyButton
                  label={messages.Copy}
                  copiedLabel={messages.Copied}
                  value={headerJson}
                />
              }
            />
            <ToolTextPane
              heading={messages.Payload}
              value={payloadJson}
              monospace
              size="sm"
              action={
                <ToolCopyButton
                  label={messages.Copy}
                  copiedLabel={messages.Copied}
                  value={payloadJson}
                />
              }
            />
          </div>
          <JwtClaims payload={decoded.token.payload} locale={locale} messages={messages} />
          <IosListSection
            className="px-0"
            header={`${messages.Signature} · ${algorithm || "?"}`}
            footer={
              result ? (
                <JwtStatusBadge
                  tone={result === "valid" ? "positive" : "negative"}
                  text={describeVerification(result, algorithm, messages)}
                />
              ) : undefined
            }
          >
            <li className="flex flex-col gap-1 px-4 py-3">
              <Text
                as="label"
                htmlFor={keyInputId}
                className="text-ios-footnote text-ios-secondary-label"
              >
                {messages["Secret or public key"]}
              </Text>
              <textarea
                id={keyInputId}
                value={input.key}
                rows={isHmac ? 2 : 6}
                spellCheck={false}
                autoCapitalize="none"
                autoCorrect="off"
                placeholder={
                  messages["Paste the HMAC secret, a PEM public key or certificate, or a JWK"]
                }
                className="w-full resize-y bg-transparent font-mono text-ios-subheadline text-ios-label caret-ios-tint outline-none placeholder:text-ios-tertiary-label"
                onChange={function updateKey(event: {
                  readonly currentTarget: { readonly value: string };
                }) {
                  onChange({ ...input, key: event.currentTarget.value });
                }}
              />
            </li>
            {isHmac ? (
              <IosSwitchRow
                label={messages["Secret is Base64-encoded"]}
                checked={input.secretIsBase64}
                onCheckedChange={function updateEncoding(secretIsBase64) {
                  onChange({ ...input, secretIsBase64 });
                }}
              />
            ) : null}
          </IosListSection>
        </>
      ) : null}
    </>
  );
}

function describeVerification(
  result: JwtVerification | "key-error",
  algorithm: string,
  messages: ToolMessages<JwtMessageKey>,
) {
  switch (result) {
    case "valid":
      return messages["Signature verified"];
    case "invalid":
      return messages["Invalid signature"];
    case "unsigned":
      return messages["This token is unsigned (alg: none)."];
    case "unsupported-algorithm":
      return messages["This algorithm cannot be verified here."];
    case "key-error":
      return formatMessage(messages["This key could not be read for {algorithm}."], { algorithm });
    default:
      throw new RangeError("Unexpected result");
  }
}
