"use client";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useId, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { JwtMessageKey } from "./jwt-messages";
import type { JwtVerifyInput } from "./jwt-tool";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolCopyButton } from "../../../../../../components/tools/tool-copy-button";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";
import { useDebouncedValue } from "../../../../../../lib/tools/use-debounced-value";
import { getKeyFamily, jwtAlgorithms, type JwtAlgorithm } from "./jwt-algorithms";
import { generateKeyPair, generateSecret } from "./jwt-keys";
import { signJwt } from "./jwt-sign";

interface JwtSignerProps {
  messages: ToolMessages<JwtMessageKey>;
  onVerify: (input: JwtVerifyInput) => void;
}

interface SignRequest {
  algorithm: JwtAlgorithm;
  key: string;
  keyId: string;
  payload: string;
  secretIsBase64: boolean;
  type: string;
}

type SignState =
  | { request: string; status: "signed"; token: string }
  | { request: string; status: "invalid-payload" | "key-error" };

const defaultPayload = JSON.stringify(
  { sub: "1234567890", name: "Ada Lovelace", admin: true, iat: 1_767_225_600 },
  null,
  2,
);

function readPayload(text: string) {
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === "object" && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/** Builds and signs a token with an HMAC secret or a private key, all through WebCrypto. */
export function JwtSigner({ messages, onVerify }: JwtSignerProps) {
  const [algorithm, setAlgorithm] = useState<JwtAlgorithm>("HS256");
  const [payload, setPayload] = useState(defaultPayload);
  const [keyId, setKeyId] = useState("");
  const [type, setType] = useState("JWT");
  const [secret, setSecret] = useState("");
  const [secretIsBase64, setSecretIsBase64] = useState(false);
  const [privateKey, setPrivateKey] = useState("");
  const [publicKey, setPublicKey] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);
  const [signState, setSignState] = useState<SignState | null>(null);
  const privateKeyId = useId();
  const isHmac = getKeyFamily(algorithm) === "hmac";
  const key = isHmac ? secret : privateKey;
  const request: SignRequest = { algorithm, key, keyId, payload, secretIsBase64, type };
  const requestKey = useDebouncedValue(JSON.stringify(request), 200);
  const currentState = signState?.request === requestKey ? signState : null;
  const token = currentState?.status === "signed" ? currentState.token : "";
  const hasKey = key.trim() !== "";

  useEffect(
    function signToken() {
      const parsedRequest = JSON.parse(requestKey) as SignRequest;
      if (!parsedRequest.key.trim()) return;
      let isCurrent = true;
      const parsedPayload = readPayload(parsedRequest.payload);
      const header: Record<string, unknown> = {};
      if (parsedRequest.type.trim()) header["typ"] = parsedRequest.type.trim();
      if (parsedRequest.keyId.trim()) header["kid"] = parsedRequest.keyId.trim();
      const signing = parsedPayload
        ? signJwt({
            algorithm: parsedRequest.algorithm,
            header,
            key: parsedRequest.key,
            payload: parsedPayload,
            secretIsBase64: parsedRequest.secretIsBase64,
          })
        : Promise.reject(new SyntaxError("Invalid payload"));
      signing
        .then(function showToken(signedToken) {
          if (isCurrent)
            setSignState({ request: requestKey, status: "signed", token: signedToken });
          return undefined;
        })
        .catch(function showError(error: unknown) {
          if (!isCurrent) return;
          setSignState({
            request: requestKey,
            status: error instanceof SyntaxError ? "invalid-payload" : "key-error",
          });
        });
      return function ignoreStaleToken() {
        isCurrent = false;
      };
    },
    [requestKey],
  );

  function updatePayloadClaims(update: (claims: Record<string, unknown>) => void) {
    const claims = readPayload(payload);
    if (!claims) return;
    update(claims);
    setPayload(JSON.stringify(claims, null, 2));
  }

  function selectAlgorithm(nextAlgorithm: JwtAlgorithm) {
    if (getKeyFamily(nextAlgorithm) !== getKeyFamily(algorithm) || nextAlgorithm.startsWith("ES")) {
      setPrivateKey("");
      setPublicKey("");
    }
    setAlgorithm(nextAlgorithm);
  }

  async function createKeys() {
    if (isHmac) {
      setSecret(generateSecret(algorithm));
      setSecretIsBase64(false);
      return;
    }
    setIsGenerating(true);
    try {
      const pair = await generateKeyPair(algorithm);
      setPrivateKey(pair.privateKey);
      setPublicKey(pair.publicKey);
    } finally {
      setIsGenerating(false);
    }
  }

  return (
    <>
      <IosListSection className="px-0" header={messages.Header}>
        <ToolSelectRow
          label={messages.Algorithm}
          value={algorithm}
          options={jwtAlgorithms.map(function createOption(value) {
            return { value, label: value };
          })}
          onChange={selectAlgorithm}
        />
        <ToolTextInputRow label={messages.Type} monospace value={type} onChange={setType} />
        <ToolTextInputRow
          label={messages["Key ID (kid)"]}
          monospace
          value={keyId}
          onChange={setKeyId}
        />
      </IosListSection>
      <ToolTextPane
        heading={messages.Payload}
        value={payload}
        monospace
        invalid={readPayload(payload) === null}
        onChange={setPayload}
        footer={
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={iosChipButtonClassName}
              onClick={function setIssuedAt() {
                updatePayloadClaims(function addIssuedAt(claims) {
                  claims["iat"] = Math.floor(Date.now() / 1_000);
                });
              }}
            >
              {messages["Set iat to Now"]}
            </button>
            <button
              type="button"
              className={iosChipButtonClassName}
              onClick={function setExpiry() {
                updatePayloadClaims(function addExpiry(claims) {
                  claims["exp"] = Math.floor(Date.now() / 1_000) + 3_600;
                });
              }}
            >
              {messages["Expire in 1 Hour"]}
            </button>
            <button
              type="button"
              className={iosChipButtonClassName}
              onClick={function setTokenId() {
                updatePayloadClaims(function addTokenId(claims) {
                  claims["jti"] = crypto.randomUUID();
                });
              }}
            >
              {messages["Add jti"]}
            </button>
          </div>
        }
      />
      <IosListSection
        className="px-0"
        header={isHmac ? messages.Secret : messages["Private key"]}
        footer={messages["Tokens and keys never leave this device."]}
      >
        <li className="flex flex-col gap-2 px-4 py-3">
          <label htmlFor={privateKeyId} className="sr-only">
            {isHmac ? messages.Secret : messages["Private key"]}
          </label>
          <textarea
            id={privateKeyId}
            value={key}
            rows={isHmac ? 2 : 8}
            spellCheck={false}
            autoCapitalize="none"
            autoCorrect="off"
            placeholder={isHmac ? "" : messages["Paste a PKCS #8 or PKCS #1 PEM, or a private JWK"]}
            className="w-full resize-y bg-transparent font-mono text-ios-subheadline text-ios-label caret-ios-tint outline-none placeholder:text-ios-tertiary-label"
            onChange={function updateKey(event) {
              if (isHmac) setSecret(event.currentTarget.value);
              else {
                setPrivateKey(event.currentTarget.value);
                setPublicKey("");
              }
            }}
          />
          <button
            type="button"
            disabled={isGenerating}
            className={cn(iosChipButtonClassName, "self-start")}
            onClick={function startGenerating() {
              void createKeys();
            }}
          >
            {isHmac ? messages["Generate Secret"] : messages["Generate Key Pair"]}
          </button>
        </li>
        {isHmac ? (
          <IosSwitchRow
            label={messages["Secret is Base64-encoded"]}
            checked={secretIsBase64}
            onCheckedChange={setSecretIsBase64}
          />
        ) : null}
      </IosListSection>
      {publicKey ? (
        <ToolTextPane
          heading={messages["Public key"]}
          value={publicKey}
          monospace
          size="sm"
          action={
            <ToolCopyButton label={messages.Copy} copiedLabel={messages.Copied} value={publicKey} />
          }
          footer={messages["Share the public key so others can verify your tokens."]}
        />
      ) : null}
      <ToolTextPane
        heading={messages["Signed token"]}
        value={token}
        monospace
        size="sm"
        action={
          <ToolCopyButton label={messages.Copy} copiedLabel={messages.Copied} value={token} />
        }
        footer={
          <>
            {currentState && currentState.status !== "signed" && hasKey ? (
              <Text role="alert" className="text-ios-footnote text-ios-red">
                {currentState.status === "invalid-payload"
                  ? messages["The payload must be a valid JSON object."]
                  : formatMessage(messages["This key could not be read for {algorithm}."], {
                      algorithm,
                    })}
              </Text>
            ) : null}
            <button
              type="button"
              disabled={!token}
              className={cn(iosChipButtonClassName, "self-start")}
              onClick={function verifyToken() {
                onVerify({
                  token,
                  key: isHmac ? secret : publicKey || privateKey,
                  secretIsBase64,
                });
              }}
            >
              {messages["Verify in Decoder"]}
            </button>
          </>
        }
      />
    </>
  );
}
