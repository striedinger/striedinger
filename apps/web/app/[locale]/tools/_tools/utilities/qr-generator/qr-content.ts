import { hasText } from "../../../../../../lib/values";
import {
  buildContactCard,
  buildEmailPayload,
  buildEventPayload,
  buildGeoPayload,
  buildPhonePayload,
  buildSmsPayload,
  buildWifiPayload,
  normalizeLink,
  type ContactCard,
  type WifiNetwork,
} from "./qr-payloads";

const qrContentTypes = [
  "url",
  "text",
  "wifi",
  "contact",
  "email",
  "sms",
  "phone",
  "geo",
  "event",
] as const;

export type QrContentType = (typeof qrContentTypes)[number];

export interface QrFields {
  contact: ContactCard;
  email: { body: string; subject: string; to: string };
  event: { description: string; end: string; location: string; start: string; title: string };
  geo: { latitude: string; longitude: string };
  phone: string;
  sms: { message: string; phone: string };
  text: string;
  url: string;
  wifi: WifiNetwork;
}

export const initialQrFields: QrFields = {
  url: "https://example.com",
  text: "",
  wifi: { ssid: "", password: "", security: "WPA", hidden: false },
  contact: {
    firstName: "",
    lastName: "",
    organization: "",
    title: "",
    mobilePhone: "",
    workPhone: "",
    email: "",
    url: "",
    street: "",
    city: "",
    region: "",
    postalCode: "",
    country: "",
  },
  email: { to: "", subject: "", body: "" },
  sms: { phone: "", message: "" },
  phone: "",
  geo: { latitude: "", longitude: "" },
  event: { title: "", location: "", description: "", start: "", end: "" },
};

export type QrPayloadResult =
  | { payload: string; status: "ready" }
  | { status: "empty" }
  | { status: "invalidLocation" };

export function buildQrPayload(type: QrContentType, fields: QrFields): QrPayloadResult {
  switch (type) {
    case "url": {
      const link = normalizeLink(fields.url);
      return link ? { status: "ready", payload: link } : { status: "empty" };
    }
    case "text":
      return fields.text ? { status: "ready", payload: fields.text } : { status: "empty" };
    case "wifi":
      return fields.wifi.ssid
        ? { status: "ready", payload: buildWifiPayload(fields.wifi) }
        : { status: "empty" };
    case "contact": {
      const { firstName, lastName, organization } = fields.contact;
      return firstName || lastName || organization
        ? { status: "ready", payload: buildContactCard(fields.contact) }
        : { status: "empty" };
    }
    case "email":
      return fields.email.to
        ? {
            status: "ready",
            payload: buildEmailPayload(fields.email.to, fields.email.subject, fields.email.body),
          }
        : { status: "empty" };
    case "sms":
      return fields.sms.phone
        ? { status: "ready", payload: buildSmsPayload(fields.sms.phone, fields.sms.message) }
        : { status: "empty" };
    case "phone":
      return fields.phone
        ? { status: "ready", payload: buildPhonePayload(fields.phone) }
        : { status: "empty" };
    case "geo": {
      if (!fields.geo.latitude || !fields.geo.longitude) return { status: "empty" };
      const payload = buildGeoPayload(Number(fields.geo.latitude), Number(fields.geo.longitude));
      return hasText(payload) ? { status: "ready", payload } : { status: "invalidLocation" };
    }
    case "event": {
      const start = Date.parse(fields.event.start);
      const end = Date.parse(fields.event.end);
      if (!fields.event.title || !Number.isFinite(start)) return { status: "empty" };
      return {
        status: "ready",
        payload: buildEventPayload({
          ...fields.event,
          start,
          end: Number.isFinite(end) ? end : start + 3_600_000,
        }),
      };
    }
    default:
      throw new RangeError("Unexpected type");
  }
}
