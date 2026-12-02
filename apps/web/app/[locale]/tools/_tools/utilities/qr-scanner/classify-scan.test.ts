import { describe, expect, it } from "vitest";

import { buildContactCard, buildWifiPayload } from "../qr-generator/qr-payloads";
import { classifyScan } from "./classify-scan";

describe("classifyScan", function () {
  it("reads Wi-Fi fields and undoes their escaping", function () {
    const payload = buildWifiPayload({
      ssid: 'Home;"Net"',
      password: "a\\b:c,d",
      security: "WPA",
      hidden: true,
    });
    expect(classifyScan(payload)).toEqual({
      kind: "wifi",
      ssid: 'Home;"Net"',
      password: "a\\b:c,d",
      security: "WPA",
      hidden: true,
    });
  });

  it("reads contact cards", function () {
    const card = buildContactCard({
      firstName: "Grace",
      lastName: "Hopper",
      organization: "Navy, US",
      title: "Rear Admiral",
      mobilePhone: "+1 555 0100",
      workPhone: "",
      email: "grace@example.com",
      url: "https://example.com",
      street: "",
      city: "Arlington",
      region: "VA",
      postalCode: "",
      country: "",
    });
    expect(classifyScan(card)).toEqual({
      kind: "contact",
      contact: {
        name: "Grace Hopper",
        organization: "Navy, US",
        title: "Rear Admiral",
        phones: ["+1 555 0100"],
        emails: ["grace@example.com"],
        urls: ["https://example.com"],
        addresses: ["Arlington, VA"],
      },
    });
  });

  it("recognizes links, messages, and plain text", function () {
    expect(classifyScan("https://example.com/a?b=1")).toEqual({
      kind: "url",
      url: "https://example.com/a?b=1",
      host: "example.com",
    });
    expect(classifyScan("SMSTO:+15550100:See you")).toEqual({
      kind: "sms",
      number: "+15550100",
      message: "See you",
    });
    expect(classifyScan("mailto:a@b.co?subject=Hi")).toMatchObject({
      kind: "email",
      address: "a@b.co",
      subject: "Hi",
    });
    expect(classifyScan("javascript:alert(1)")).toEqual({ kind: "text" });
  });
});
