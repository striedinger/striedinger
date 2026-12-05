export const keyPairGeneratorMessageKeys = [
  "Copy",
  "Copied",
  "Download",
  "Options",
  "Algorithm",
  "Comment",
  "Key format",
  "Generate Key Pair",
  "Generating…",
  "Something went wrong. Try again.",
  "Fingerprint",
  "Public key",
  "Private key",
  "Recommended for SSH and signing. Fast and small.",
  "Widely supported elliptic-curve key.",
  "Compatible with older systems. Larger keys take a few seconds to create.",
  "This browser can’t create Ed25519 keys. Choose ECDSA or RSA.",
  "Keep the private key secret. Anyone who has it can sign in or sign as you.",
  "The private key has no passphrase. Add one with ssh-keygen -p -f before you store it.",
  "Keys are created on this device with Web Crypto and never sent anywhere.",
] as const;

export type KeyPairGeneratorMessageKey = (typeof keyPairGeneratorMessageKeys)[number];
