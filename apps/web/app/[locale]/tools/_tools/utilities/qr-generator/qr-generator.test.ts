import { describe, expect, it } from "vitest";

import { isScannableColorPair } from "../shared/color-contrast";
import {
  buildContactCard,
  buildEmailPayload,
  buildEventPayload,
  buildGeoPayload,
  buildWifiPayload,
  escapeWifiValue,
  normalizeLink,
} from "./qr-payloads";
import { createQrMatrix, renderQrSvg } from "./qr-render";

describe("Wi-Fi payloads", function () {
  it("escapes every reserved character", function () {
    expect(escapeWifiValue('a\\b;c,d:e"f')).toBe('a\\\\b\\;c\\,d\\:e\\"f');
  });

  it("builds networks with and without passwords", function () {
    expect(
      buildWifiPayload({ ssid: "Café;Net", password: "p:ss", security: "WPA", hidden: true }),
    ).toBe("WIFI:T:WPA;S:Café\\;Net;P:p\\:ss;H:true;;");
    expect(
      buildWifiPayload({ ssid: "Open", password: "x", security: "nopass", hidden: false }),
    ).toBe("WIFI:T:nopass;S:Open;;");
  });
});

describe("contact and event payloads", function () {
  it("writes a vCard 3.0 with escaped values and CRLF line breaks", function () {
    const card = buildContactCard({
      firstName: "Ada",
      lastName: "Lovelace",
      organization: "Analytical Engines, Ltd.",
      title: "",
      mobilePhone: "+44 20 7946 0000",
      workPhone: "",
      email: "ada@example.com",
      url: "",
      street: "12 St; James",
      city: "London",
      region: "",
      postalCode: "",
      country: "UK",
    });
    expect(card.split("\r\n")).toEqual([
      "BEGIN:VCARD",
      "VERSION:3.0",
      "N:Lovelace;Ada;;;",
      "FN:Ada Lovelace",
      "ORG:Analytical Engines\\, Ltd.",
      "TEL;TYPE=CELL:+44 20 7946 0000",
      "EMAIL;TYPE=INTERNET:ada@example.com",
      "ADR;TYPE=WORK:;;12 St\\; James;London;;;UK",
      "END:VCARD",
    ]);
  });

  it("writes events in UTC and links with encoded fields", function () {
    expect(
      buildEventPayload({
        title: "Launch, v2",
        start: Date.UTC(2026, 11, 2, 15, 30),
        end: Date.UTC(2026, 11, 2, 16, 0),
        location: "",
        description: "",
      }),
    ).toBe(
      "BEGIN:VEVENT\r\nSUMMARY:Launch\\, v2\r\nDTSTART:20261202T153000Z\r\nDTEND:20261202T160000Z\r\nEND:VEVENT",
    );
    expect(buildEmailPayload("a@b.co", "Hi there", "")).toBe("mailto:a@b.co?subject=Hi%20there");
    expect(buildGeoPayload(91, 0)).toBeUndefined();
    expect(normalizeLink("example.com")).toBe("https://example.com");
    expect(normalizeLink("mailto:a@b.co")).toBe("mailto:a@b.co");
  });
});

function matrixOf(text: string) {
  const matrix = createQrMatrix(text, "L", 4);
  if (!matrix) throw new Error("Too much content");
  return matrix;
}

describe("QR rendering", function () {
  it("adds the quiet zone around the smallest symbol", function () {
    const matrix = matrixOf("hello");
    expect(matrix.size).toBe(29);
    const svg = renderQrSvg(matrix, {
      foreground: "#000000",
      background: "#ffffff",
      shape: "dots",
    });
    expect(svg).toContain('viewBox="0 0 29 29"');
    expect(svg).toContain("<circle");
  });

  it("reports content that is too long for a QR code", function () {
    expect(createQrMatrix("x".repeat(8_000), "H", 4)).toBeUndefined();
  });

  it("flags light-on-dark and low-contrast colors", function () {
    expect(isScannableColorPair("#000000", "#ffffff")).toBe(true);
    expect(isScannableColorPair("#ffffff", "#000000")).toBe(false);
    expect(isScannableColorPair("#999999", "#ffffff")).toBe(false);
  });
});
