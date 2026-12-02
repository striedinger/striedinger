import type { TranslationCatalog } from "@workspace/i18n";

import type { messages as englishMessages } from "./en";

export const messages: TranslationCatalog<typeof englishMessages> = {
  "Password Generator": "Generador de contraseñas",
  "Strong passwords, memorable passphrases, and PINs":
    "Contraseñas seguras, frases de contraseña fáciles de recordar y PIN",
  "Secret Generator": "Generador de secretos",
  "Random keys and strings as hex, Base64, Base64URL, or any alphabet":
    "Claves y cadenas aleatorias en hexadecimal, Base64, Base64URL o cualquier alfabeto",
  Authenticator: "Autenticador",
  "Live TOTP codes from a secret or otpauth link, plus setup QR codes":
    "Códigos TOTP en directo a partir de un secreto o enlace otpauth, y códigos QR de configuración",
  "Key Pair Generator": "Generador de pares de claves",
  "Ed25519, RSA, and ECDSA keys as OpenSSH, PEM, and JWK":
    "Claves Ed25519, RSA y ECDSA en OpenSSH, PEM y JWK",
  "Encrypt and Decrypt": "Cifrar y descifrar",
  "Lock text or files with a password using AES-256-GCM":
    "Protege texto o archivos con una contraseña mediante AES-256-GCM",
};
