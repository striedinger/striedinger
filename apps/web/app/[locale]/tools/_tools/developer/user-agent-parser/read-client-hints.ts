import type { UserAgentHints } from "./parse-user-agent";

interface UserAgentData {
  getHighEntropyValues: (hints: string[]) => Promise<UserAgentHints>;
}

const requestedHints = ["architecture", "bitness", "fullVersionList", "model", "platformVersion"];

/** Reads this browser's User-Agent Client Hints, or `undefined` where the browser has none. */
export async function readClientHints() {
  const userAgentData = (navigator as Navigator & { userAgentData?: UserAgentData }).userAgentData;
  if (!userAgentData) return undefined;
  try {
    return await userAgentData.getHighEntropyValues(requestedHints);
  } catch {
    return undefined;
  }
}
