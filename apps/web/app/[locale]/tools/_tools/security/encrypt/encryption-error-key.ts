import type { EncryptMessageKey } from "./encrypt-messages";

import { EncryptionError } from "./encryption-format";

export function getEncryptionErrorKey(error: unknown): EncryptMessageKey {
  if (!(error instanceof EncryptionError))
    return "The data was changed or is incomplete, so it can’t be decrypted.";
  switch (error.reason) {
    case "password":
      return "The password is wrong.";
    case "format":
      return "This isn’t text or a file encrypted with this tool.";
    case "unsupported":
      return "This was encrypted with a newer version of the tool.";
    case "corrupted":
      return "The data was changed or is incomplete, so it can’t be decrypted.";
    default:
      throw new RangeError("Unexpected reason");
  }
}
