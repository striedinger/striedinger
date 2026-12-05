import type { ToolCatalogEntry } from "../tool-catalog-types";

export const securityTools = [
  {
    slug: "password-generator",
    category: "security",
    name: "Password Generator",
    description: "Strong passwords, memorable passphrases, and PINs",
    keywords: ["password", "passphrase", "pin", "entropy", "diceware"],
  },
  {
    slug: "secret-generator",
    category: "security",
    name: "Secret Generator",
    description: "Random keys and strings as hex, Base64, Base64URL, or any alphabet",
    keywords: ["random string", "api key", "secret key", "random hex", "random base64", "token"],
    alsoIn: ["developer"],
  },
  {
    slug: "totp-generator",
    category: "security",
    name: "Authenticator",
    description: "Live TOTP codes from a secret or otpauth link, plus setup QR codes",
    keywords: ["totp", "2fa", "otp", "google authenticator"],
  },
  {
    slug: "key-pair-generator",
    category: "security",
    name: "Key Pair Generator",
    description: "Ed25519, RSA, and ECDSA keys as OpenSSH, PEM, and JWK",
    keywords: ["ssh key", "rsa", "ecdsa", "ed25519", "pem", "jwk"],
    alsoIn: ["developer"],
  },
  {
    slug: "encrypt",
    category: "security",
    name: "Encrypt and Decrypt",
    description: "Lock text or files with a password using AES-256-GCM",
    keywords: ["encrypt text", "decrypt text", "encrypt file", "decrypt file", "aes"],
    alsoIn: ["files", "text"],
  },
] as const satisfies readonly ToolCatalogEntry[];
