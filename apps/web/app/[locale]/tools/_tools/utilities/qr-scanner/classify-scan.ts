import { hasText } from "../../../../../../lib/values";
interface ContactDetails {
  readonly addresses: string[];
  readonly emails: string[];
  name: string;
  organization: string;
  readonly phones: string[];
  title: string;
  readonly urls: string[];
}

export type ScanContent =
  | { readonly kind: "url"; readonly host: string; readonly url: string }
  | {
      readonly hidden: boolean;
      readonly kind: "wifi";
      readonly password: string;
      readonly security: string;
      readonly ssid: string;
    }
  | { readonly contact: ContactDetails; readonly kind: "contact" }
  | {
      readonly address: string;
      readonly body: string;
      readonly kind: "email";
      readonly subject: string;
    }
  | { readonly kind: "phone"; readonly number: string }
  | { readonly kind: "sms"; readonly message: string; readonly number: string }
  | { readonly kind: "geo"; readonly latitude: number; readonly longitude: number }
  | {
      readonly kind: "event";
      readonly location: string;
      readonly start: string;
      readonly summary: string;
    }
  | { readonly kind: "text" };

export function classifyScan(text: string): ScanContent {
  const trimmed = text.trim();
  const lower = trimmed.toLowerCase();
  if (lower.startsWith("wifi:")) return parseWifi(trimmed);
  if (lower.startsWith("begin:vcard")) return { kind: "contact", contact: parseVCard(trimmed) };
  if (lower.startsWith("mecard:")) return { kind: "contact", contact: parseMeCard(trimmed) };
  if (lower.startsWith("begin:vevent") || lower.startsWith("begin:vcalendar")) {
    return parseEvent(trimmed);
  }
  if (lower.startsWith("mailto:")) return parseEmail(trimmed);
  if (lower.startsWith("tel:")) return { kind: "phone", number: trimmed.slice(4) };
  if (lower.startsWith("smsto:") || lower.startsWith("sms:")) return parseSms(trimmed);
  if (lower.startsWith("geo:")) {
    const [latitude, longitude] = trimmed.slice(4).split(/[,;?]/u).map(Number);
    if (Number.isFinite(latitude) && Number.isFinite(longitude)) {
      return { kind: "geo", latitude: latitude ?? 0, longitude: longitude ?? 0 };
    }
  }
  if (/^https?:\/\/\S+$/iu.test(trimmed)) {
    try {
      const url = new URL(trimmed);
      return { kind: "url", url: url.href, host: url.host };
    } catch {
      return { kind: "text" };
    }
  }
  return { kind: "text" };
}

function splitEscaped(text: string, separator: string) {
  const parts: string[] = [];
  let current = "";
  for (let index = 0; index < text.length; index += 1) {
    const character = text.charAt(index);
    if (character === "\\" && index + 1 < text.length) {
      current += text.charAt(index + 1);
      index += 1;
    } else if (character === separator) {
      parts.push(current);
      current = "";
    } else {
      current += character;
    }
  }
  parts.push(current);
  return parts;
}

function parseWifi(text: string): ScanContent {
  const fields = new Map<string, string>();
  for (const part of splitEscaped(text.slice(5), ";")) {
    const separatorIndex = part.indexOf(":");
    if (separatorIndex > 0) {
      fields.set(part.slice(0, separatorIndex).toUpperCase(), part.slice(separatorIndex + 1));
    }
  }
  return {
    kind: "wifi",
    ssid: fields.get("S") ?? "",
    password: fields.get("P") ?? "",
    security: fields.get("T") ?? "nopass",
    hidden: fields.get("H")?.toLowerCase() === "true",
  };
}

function unescapeCardText(value: string) {
  return value.replaceAll(/\\([nN,;\\])/gu, function unescape(_match, character: string) {
    return character.toLowerCase() === "n" ? "\n" : character;
  });
}

function readCardLines(text: string) {
  return text
    .replaceAll(/\r?\n[ \t]/gu, "")
    .split(/\r?\n/u)
    .map(function splitLine(line) {
      const separatorIndex = line.indexOf(":");
      const name = line.slice(0, Math.max(0, separatorIndex)).split(";")[0]?.toUpperCase() ?? "";
      return { name, value: line.slice(separatorIndex + 1) };
    });
}

function parseVCard(text: string): ContactDetails {
  const contact: ContactDetails = {
    name: "",
    organization: "",
    title: "",
    phones: [],
    emails: [],
    urls: [],
    addresses: [],
  };
  let structuredName = "";
  for (const { name, value } of readCardLines(text)) {
    switch (name) {
      case "FN":
        contact.name = unescapeCardText(value);
        break;
      case "N":
        structuredName = splitEscaped(value, ";")
          .slice(0, 2)
          .toReversed()
          .filter(Boolean)
          .join(" ");
        break;
      case "ORG":
        contact.organization = splitEscaped(value, ";").filter(Boolean).join(", ");
        break;
      case "TITLE":
        contact.title = unescapeCardText(value);
        break;
      case "TEL":
        contact.phones.push(value);
        break;
      case "EMAIL":
        contact.emails.push(value);
        break;
      case "URL":
        contact.urls.push(unescapeCardText(value));
        break;
      case "ADR":
        contact.addresses.push(splitEscaped(value, ";").filter(Boolean).join(", "));
        break;
      default:
        break;
    }
  }
  if (!contact.name) contact.name = structuredName;
  return contact;
}

function parseMeCard(text: string): ContactDetails {
  const contact: ContactDetails = {
    name: "",
    organization: "",
    title: "",
    phones: [],
    emails: [],
    urls: [],
    addresses: [],
  };
  for (const part of splitEscaped(text.slice(7), ";")) {
    const separatorIndex = part.indexOf(":");
    const key = part.slice(0, Math.max(0, separatorIndex)).toUpperCase();
    const value = part.slice(separatorIndex + 1);
    if (key === "N") contact.name = value.split(",").toReversed().join(" ").trim();
    else if (key === "ORG") contact.organization = value;
    else if (key === "TEL") contact.phones.push(value);
    else if (key === "EMAIL") contact.emails.push(value);
    else if (key === "URL") contact.urls.push(value);
    else if (key === "ADR") contact.addresses.push(value);
  }
  return contact;
}

function parseEvent(text: string): ScanContent {
  let summary = "";
  let start = "";
  let location = "";
  for (const { name, value } of readCardLines(text)) {
    if (name === "SUMMARY") summary = unescapeCardText(value);
    else if (name === "DTSTART") start = formatCalendarStamp(value);
    else if (name === "LOCATION") location = unescapeCardText(value);
  }
  return { kind: "event", summary, start, location };
}

function formatCalendarStamp(value: string) {
  const match = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z?))?$/u.exec(value);
  if (!match) return value;
  const date = `${match[1]}-${match[2]}-${match[3]}`;
  return hasText(match[4])
    ? `${date} ${match[4]}:${match[5]}${hasText(match[7]) ? " UTC" : ""}`
    : date;
}

function parseEmail(text: string): ScanContent {
  const [address = "", query = ""] = text.slice(7).split("?");
  const parameters = new URLSearchParams(query);
  return {
    kind: "email",
    address: decodeURIComponent(address),
    subject: parameters.get("subject") ?? "",
    body: parameters.get("body") ?? "",
  };
}

function parseSms(text: string): ScanContent {
  const body = text.slice(text.indexOf(":") + 1);
  const separatorIndex = body.search(/[:?]/u);
  if (separatorIndex === -1) return { kind: "sms", number: body, message: "" };
  const rest = body.slice(separatorIndex + 1);
  const message =
    body.charAt(separatorIndex) === "?" ? (new URLSearchParams(rest).get("body") ?? "") : rest;
  return { kind: "sms", number: body.slice(0, separatorIndex), message };
}
