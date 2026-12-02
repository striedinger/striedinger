import type { TranslationCatalog } from "@workspace/i18n";

import type { messages as englishMessages } from "./en";

export const messages: TranslationCatalog<typeof englishMessages> = {
  "Password Generator": "Generatore di password",
  "Strong passwords, memorable passphrases, and PINs":
    "Password robuste, passphrase facili da ricordare e PIN",
  "Secret Generator": "Generatore di segreti",
  "Random keys and strings as hex, Base64, Base64URL, or any alphabet":
    "Chiavi e stringhe casuali in esadecimale, Base64, Base64URL o con qualsiasi alfabeto",
  Authenticator: "Autenticatore",
  "Live TOTP codes from a secret or otpauth link, plus setup QR codes":
    "Codici TOTP in tempo reale da un segreto o un link otpauth, più codici QR di configurazione",
  "Key Pair Generator": "Generatore di coppie di chiavi",
  "Ed25519, RSA, and ECDSA keys as OpenSSH, PEM, and JWK":
    "Chiavi Ed25519, RSA ed ECDSA in OpenSSH, PEM e JWK",
  "Encrypt and Decrypt": "Cifra e decifra",
  "Lock text or files with a password using AES-256-GCM":
    "Proteggi testi o file con una password usando AES-256-GCM",
};
