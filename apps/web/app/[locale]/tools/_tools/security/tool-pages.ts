import type { ToolPageLoaders } from "../tool-page-types";

export const securityToolPages: ToolPageLoaders = {
  "password-generator": function loadPasswordGenerator() {
    return import("./password-generator/password-generator-page");
  },
  "secret-generator": function loadSecretGenerator() {
    return import("./secret-generator/secret-generator-page");
  },
  "totp-generator": function loadTotpGenerator() {
    return import("./totp-generator/totp-generator-page");
  },
  "key-pair-generator": function loadKeyPairGenerator() {
    return import("./key-pair-generator/key-pair-generator-page");
  },
  encrypt: function loadEncrypt() {
    return import("./encrypt/encrypt-page");
  },
};
