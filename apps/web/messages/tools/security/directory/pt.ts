import type { TranslationCatalog } from "@workspace/i18n";

import type { messages as englishMessages } from "./en";

export const messages: TranslationCatalog<typeof englishMessages> = {
  "Password Generator": "Gerador de senhas",
  "Strong passwords, memorable passphrases, and PINs":
    "Senhas fortes, frases-senha fáceis de lembrar e PINs",
  "Secret Generator": "Gerador de segredos",
  "Random keys and strings as hex, Base64, Base64URL, or any alphabet":
    "Chaves e strings aleatórias em hexadecimal, Base64, Base64URL ou qualquer alfabeto",
  Authenticator: "Autenticador",
  "Live TOTP codes from a secret or otpauth link, plus setup QR codes":
    "Códigos TOTP ao vivo a partir de um segredo ou link otpauth, além de QR codes de configuração",
  "Key Pair Generator": "Gerador de pares de chaves",
  "Ed25519, RSA, and ECDSA keys as OpenSSH, PEM, and JWK":
    "Chaves Ed25519, RSA e ECDSA em OpenSSH, PEM e JWK",
  "Encrypt and Decrypt": "Criptografar e descriptografar",
  "Lock text or files with a password using AES-256-GCM":
    "Proteja textos ou arquivos com senha usando AES-256-GCM",
};
