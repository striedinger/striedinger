import type * as React from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { HashGeneratorMessageKey } from "./hash-generator-messages";
import type { HashDigests } from "./hash-stream";

import { ToolCopyValueRow } from "../../../../../../components/tools/tool-copy-value-row";
import {
  formatDigest,
  hashAlgorithmLabels,
  hashAlgorithms,
  type DigestFormat,
} from "./hash-algorithms";

interface HashDigestRowsProps {
  readonly digests: HashDigests;
  readonly format: DigestFormat;
  readonly isHmac: boolean;
  readonly messages: ToolMessages<HashGeneratorMessageKey>;
}

export function HashDigestRows<Props extends HashDigestRowsProps>({
  digests,
  format,
  isHmac,
  messages,
}: Readonly<Props>) {
  return hashAlgorithms.map(function renderDigest(algorithm): React.JSX.Element | null {
    const digest = digests[algorithm];
    if (!digest) return null;
    const label = hashAlgorithmLabels[algorithm];
    return (
      <ToolCopyValueRow
        key={algorithm}
        label={isHmac ? `HMAC-${label}` : label}
        value={formatDigest(digest, format)}
        monospace
        copyLabel={messages.Copy}
        copiedLabel={messages.Copied}
      />
    );
  });
}
