import type { TranslationCatalog } from "@workspace/i18n";

import type { messages as englishMessages } from "./en";

export const messages: TranslationCatalog<typeof englishMessages> = {
  "Password Generator": "パスワード生成",
  "Strong passwords, memorable passphrases, and PINs":
    "強力なパスワード、覚えやすいパスフレーズ、PIN",
  "Secret Generator": "シークレット生成",
  "Random keys and strings as hex, Base64, Base64URL, or any alphabet":
    "16 進数、Base64、Base64URL、任意の文字セットでランダムな鍵や文字列を作成",
  Authenticator: "認証コード",
  "Live TOTP codes from a secret or otpauth link, plus setup QR codes":
    "シークレットや otpauth リンクからのリアルタイム TOTP コードと設定用 QR コード",
  "Key Pair Generator": "鍵ペア生成",
  "Ed25519, RSA, and ECDSA keys as OpenSSH, PEM, and JWK":
    "Ed25519、RSA、ECDSA の鍵を OpenSSH、PEM、JWK 形式で作成",
  "Encrypt and Decrypt": "暗号化と復号",
  "Lock text or files with a password using AES-256-GCM":
    "AES-256-GCM でテキストやファイルをパスワード保護",
};
