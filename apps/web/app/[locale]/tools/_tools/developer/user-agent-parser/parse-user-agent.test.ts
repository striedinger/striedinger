import { describe, expect, it } from "vitest";

import { detectBot, parseUserAgent } from "./parse-user-agent";
import { sampleUserAgents } from "./sample-user-agents";

function findSample(label: string) {
  return (
    sampleUserAgents.find(function matchesLabel(sample) {
      return sample.label === label;
    })?.value ?? ""
  );
}

describe("parseUserAgent", function () {
  it("reads browser, engine, OS, and device type", function () {
    const iphone = parseUserAgent(findSample("Safari · iPhone"));
    expect(iphone).toMatchObject({
      browserName: "Safari",
      engineName: "WebKit",
      osName: "iOS",
      platformType: "mobile",
      platformVendor: "Apple",
      bot: undefined,
    });
    const edge = parseUserAgent(findSample("Edge · Windows"));
    expect(edge.browserName).toBe("Microsoft Edge");
    expect(edge.engineName).toBe("Blink");
    expect(edge.osName).toBe("Windows");
  });

  it("flags crawlers and scripts", function () {
    expect(detectBot(findSample("Googlebot"))).toBe("Googlebot");
    expect(detectBot("curl/8.4.0")).toBe("curl");
    expect(detectBot("ExampleCrawler/1.0 (crawler; +https://x.test)")).toBe("");
    expect(detectBot(findSample("Firefox · Linux"))).toBeUndefined();
  });
});
