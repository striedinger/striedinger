import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { Base64DecodeResult } from "./base64-codec";
import type { Base64MessageKey } from "./base64-messages";

import { formatMessage } from "../../../../../../components/tools/tool-messages";

/** The translated reason Base64 could not be decoded. */
export function describeBase64Error(
  result: Exclude<Base64DecodeResult, { ok: true }>,
  messages: ToolMessages<Base64MessageKey>,
) {
  return result.reason === "invalid-length"
    ? messages["The Base64 text is cut short: one character is missing or extra."]
    : formatMessage(messages["“{character}” at position {position} is not a Base64 character."], {
        character: result.character,
        position: result.position,
      });
}
