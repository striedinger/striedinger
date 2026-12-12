import type { UserAgentHints } from "./parse-user-agent";

interface UserAgentData {
  readonly getHighEntropyValues: (hints: readonly string[]) => Promise<UserAgentHints>;
}

const requestedHints = ["architecture", "bitness", "fullVersionList", "model", "platformVersion"];

export async function readClientHints(): Promise<UserAgentHints | undefined> {
  const userAgentData = (navigator as Navigator & { readonly userAgentData?: UserAgentData })
    .userAgentData;
  if (!userAgentData) return undefined;
  try {
    return await userAgentData.getHighEntropyValues(requestedHints);
  } catch {
    return undefined;
  }
}
