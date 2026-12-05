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
  digests: HashDigests;
  format: DigestFormat;
  isHmac: boolean;
  messages: ToolMessages<HashGeneratorMessageKey>;
}

/** One tap-to-copy row per computed digest. */
export function HashDigestRows({ digests, format, isHmac, messages }: HashDigestRowsProps) {
  return hashAlgorithms.map(function renderDigest(algorithm) {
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
