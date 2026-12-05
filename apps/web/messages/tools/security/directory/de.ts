import type { TranslationCatalog } from "@workspace/i18n";

import type { messages as englishMessages } from "./en";

export const messages: TranslationCatalog<typeof englishMessages> = {
  "Password Generator": "Passwortgenerator",
  "Strong passwords, memorable passphrases, and PINs":
    "Starke Passwörter, einprägsame Passphrasen und PINs",
  "Secret Generator": "Geheimnis-Generator",
  "Random keys and strings as hex, Base64, Base64URL, or any alphabet":
    "Zufällige Schlüssel und Zeichenketten als Hex, Base64, Base64URL oder mit beliebigem Alphabet",
  Authenticator: "Authenticator",
  "Live TOTP codes from a secret or otpauth link, plus setup QR codes":
    "Live-TOTP-Codes aus einem Geheimnis oder otpauth-Link sowie Einrichtungs-QR-Codes",
  "Key Pair Generator": "Schlüsselpaar-Generator",
  "Ed25519, RSA, and ECDSA keys as OpenSSH, PEM, and JWK":
    "Ed25519-, RSA- und ECDSA-Schlüssel als OpenSSH, PEM und JWK",
  "Encrypt and Decrypt": "Ver- und Entschlüsseln",
  "Lock text or files with a password using AES-256-GCM":
    "Texte oder Dateien mit einem Passwort per AES-256-GCM schützen",
};
