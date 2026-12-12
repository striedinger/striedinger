"use client";
import type * as React from "react";

import { LockIcon } from "@workspace/icons/lock-icon";
import { Text } from "@workspace/ui/components/text";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { GeneratedKeyPair, KeyAlgorithm } from "./generate-key-pair";
import type { KeyPairGeneratorMessageKey } from "./key-pair-generator-messages";

import { iosFilledButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { ToolCopyValueRow } from "../../../../../../components/tools/tool-copy-value-row";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { generateKeyPair, isKeyAlgorithmSupported, keyAlgorithms } from "./generate-key-pair";
import { KeyOutputPane } from "./key-output-pane";

interface KeyPairGeneratorProps {
  readonly messages: ToolMessages<KeyPairGeneratorMessageKey>;
}

type KeyFormat = "openssh" | "pem" | "jwk";

const algorithmLabels = {
  ed25519: "Ed25519",
  "ecdsa-p256": "ECDSA P-256",
  "ecdsa-p384": "ECDSA P-384",
  "ecdsa-p521": "ECDSA P-521",
  "rsa-2048": "RSA 2048",
  "rsa-3072": "RSA 3072",
  "rsa-4096": "RSA 4096",
} as const satisfies Record<KeyAlgorithm, string>;

const sshFileNames = {
  ed25519: "id_ed25519",
  "ecdsa-p256": "id_ecdsa",
  "ecdsa-p384": "id_ecdsa",
  "ecdsa-p521": "id_ecdsa",
  "rsa-2048": "id_rsa",
  "rsa-3072": "id_rsa",
  "rsa-4096": "id_rsa",
} as const satisfies Record<KeyAlgorithm, string>;

function getAlgorithmHintKey(algorithm: KeyAlgorithm): KeyPairGeneratorMessageKey {
  if (algorithm === "ed25519") return "Recommended for SSH and signing. Fast and small.";
  if (algorithm.startsWith("ecdsa")) return "Widely supported elliptic-curve key.";
  return "Compatible with older systems. Larger keys take a few seconds to create.";
}

function getKeyTexts(pair: GeneratedKeyPair, format: KeyFormat) {
  const baseName = sshFileNames[pair.algorithm];
  switch (format) {
    case "openssh":
      return {
        publicKey: pair.openSshPublicKey,
        privateKey: pair.openSshPrivateKey,
        publicFile: `${baseName}.pub`,
        privateFile: baseName,
      };
    case "pem":
      return {
        publicKey: pair.pemPublicKey,
        privateKey: pair.pemPrivateKey,
        publicFile: `${baseName}-public.pem`,
        privateFile: `${baseName}-private.pem`,
      };
    case "jwk":
      return {
        publicKey: pair.publicJwk,
        privateKey: pair.privateJwk,
        publicFile: `${baseName}-public.jwk.json`,
        privateFile: `${baseName}-private.jwk.json`,
      };
    default:
      throw new RangeError("Unexpected format");
  }
}

export function KeyPairGenerator({ messages }: KeyPairGeneratorProps): React.JSX.Element {
  const [algorithm, setAlgorithm] = useState<KeyAlgorithm>("ed25519");
  const [comment, setComment] = useState("");
  const [format, setFormat] = useState<KeyFormat>("openssh");
  const [pair, setPair] = useState<GeneratedKeyPair | undefined>();
  const [isGenerating, setIsGenerating] = useState(false);
  const [failure, setFailure] = useState<"unsupported" | "failed" | undefined>();
  const texts = pair ? getKeyTexts(pair, format) : undefined;

  async function generate() {
    setIsGenerating(true);
    setFailure(undefined);
    try {
      setPair(await generateKeyPair(algorithm, comment));
    } catch {
      setPair(undefined);
      setFailure((await isKeyAlgorithmSupported(algorithm)) ? "failed" : "unsupported");
    } finally {
      setIsGenerating(false);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2 lg:items-start lg:gap-5">
      <div className="flex min-w-0 flex-col gap-6">
        <IosListSection
          className="px-0"
          header={messages.Options}
          footer={messages[getAlgorithmHintKey(algorithm)]}
        >
          <ToolSelectRow
            label={messages.Algorithm}
            value={algorithm}
            options={keyAlgorithms.map(function createOption(option) {
              return { value: option, label: algorithmLabels[option] };
            })}
            onChange={setAlgorithm}
          />
          <ToolTextInputRow
            label={messages.Comment}
            placeholder="you@example.com"
            value={comment}
            onChange={setComment}
          />
        </IosListSection>
        <button
          type="button"
          className={iosFilledButtonClassName}
          disabled={isGenerating}
          onClick={function startGeneration() {
            void generate();
          }}
        >
          <LockIcon aria-hidden="true" />
          {isGenerating ? messages["Generating…"] : messages["Generate Key Pair"]}
        </button>
        {failure ? (
          <Text role="alert" className="px-5 text-ios-footnote text-ios-red">
            {failure === "unsupported"
              ? messages["This browser can’t create Ed25519 keys. Choose ECDSA or RSA."]
              : messages["Something went wrong. Try again."]}
          </Text>
        ) : null}
        <Text className="px-5 text-ios-footnote text-ios-secondary-label">
          {messages["Keys are created on this device with Web Crypto and never sent anywhere."]}
        </Text>
      </div>
      {pair && texts ? (
        <div className="flex min-w-0 flex-col gap-6">
          <IosListSection className="px-0">
            <ToolCopyValueRow
              label={messages.Fingerprint}
              value={pair.fingerprint}
              monospace
              copyLabel={messages.Copy}
              copiedLabel={messages.Copied}
            />
          </IosListSection>
          <IosSegmentedControl
            label={messages["Key format"]}
            value={format}
            options={[
              { value: "openssh", label: "OpenSSH" },
              { value: "pem", label: "PEM" },
              { value: "jwk", label: "JWK" },
            ]}
            onChange={setFormat}
          />
          <KeyOutputPane
            heading={messages["Public key"]}
            value={texts.publicKey}
            fileName={texts.publicFile}
            copyLabel={messages.Copy}
            copiedLabel={messages.Copied}
            downloadLabel={messages.Download}
          />
          <KeyOutputPane
            heading={messages["Private key"]}
            value={texts.privateKey}
            fileName={texts.privateFile}
            copyLabel={messages.Copy}
            copiedLabel={messages.Copied}
            downloadLabel={messages.Download}
          />
          <ul className="flex list-disc flex-col gap-1 pr-5 pl-9 text-ios-footnote text-ios-orange">
            <li>
              {
                messages[
                  "Keep the private key secret. Anyone who has it can sign in or sign as you."
                ]
              }
            </li>
            {format === "openssh" ? (
              <li>
                {
                  messages[
                    "The private key has no passphrase. Add one with ssh-keygen -p -f before you store it."
                  ]
                }
              </li>
            ) : null}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
