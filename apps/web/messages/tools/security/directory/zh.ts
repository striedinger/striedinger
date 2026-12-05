import type { TranslationCatalog } from "@workspace/i18n";

import type { messages as englishMessages } from "./en";

export const messages: TranslationCatalog<typeof englishMessages> = {
  "Password Generator": "密码生成器",
  "Strong passwords, memorable passphrases, and PINs": "强密码、易记的密码短语和 PIN 码",
  "Secret Generator": "密钥生成器",
  "Random keys and strings as hex, Base64, Base64URL, or any alphabet":
    "以十六进制、Base64、Base64URL 或任意字母表生成随机密钥和字符串",
  Authenticator: "验证器",
  "Live TOTP codes from a secret or otpauth link, plus setup QR codes":
    "根据密钥或 otpauth 链接实时生成 TOTP 验证码，并生成设置二维码",
  "Key Pair Generator": "密钥对生成器",
  "Ed25519, RSA, and ECDSA keys as OpenSSH, PEM, and JWK":
    "生成 OpenSSH、PEM 和 JWK 格式的 Ed25519、RSA 与 ECDSA 密钥",
  "Encrypt and Decrypt": "加密与解密",
  "Lock text or files with a password using AES-256-GCM": "使用 AES-256-GCM 以密码保护文本或文件",
};
