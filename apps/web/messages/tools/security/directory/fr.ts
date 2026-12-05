import type { TranslationCatalog } from "@workspace/i18n";

import type { messages as englishMessages } from "./en";

export const messages: TranslationCatalog<typeof englishMessages> = {
  "Password Generator": "Générateur de mots de passe",
  "Strong passwords, memorable passphrases, and PINs":
    "Mots de passe robustes, phrases de passe mémorisables et codes PIN",
  "Secret Generator": "Générateur de secrets",
  "Random keys and strings as hex, Base64, Base64URL, or any alphabet":
    "Clés et chaînes aléatoires en hexadécimal, Base64, Base64URL ou avec n’importe quel alphabet",
  Authenticator: "Authentificateur",
  "Live TOTP codes from a secret or otpauth link, plus setup QR codes":
    "Codes TOTP en direct à partir d’un secret ou d’un lien otpauth, et codes QR de configuration",
  "Key Pair Generator": "Générateur de paires de clés",
  "Ed25519, RSA, and ECDSA keys as OpenSSH, PEM, and JWK":
    "Clés Ed25519, RSA et ECDSA au format OpenSSH, PEM et JWK",
  "Encrypt and Decrypt": "Chiffrer et déchiffrer",
  "Lock text or files with a password using AES-256-GCM":
    "Protégez du texte ou des fichiers par mot de passe avec AES-256-GCM",
};
