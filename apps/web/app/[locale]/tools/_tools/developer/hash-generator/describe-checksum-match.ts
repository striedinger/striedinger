import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { HashGeneratorMessageKey } from "./hash-generator-messages";
import type { HashDigests } from "./hash-stream";

import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { findMatchingAlgorithms, hashAlgorithmLabels, parseChecksum } from "./hash-algorithms";

/** Whether the digests contain the expected checksum, as badge text; null when none is given. */
export function describeChecksumMatch(
  expected: string,
  digests: HashDigests,
  messages: ToolMessages<HashGeneratorMessageKey>,
) {
  if (!expected.trim()) return null;
  const checksum = parseChecksum(expected);
  const matches = checksum ? findMatchingAlgorithms(checksum, digests) : [];
  return matches.length > 0
    ? {
        matches: true,
        text: formatMessage(messages["Matches {algorithm}"], {
          algorithm: matches
            .map(function labelAlgorithm(algorithm) {
              return hashAlgorithmLabels[algorithm];
            })
            .join(", "),
        }),
      }
    : { matches: false, text: messages["Does not match any digest"] };
}
