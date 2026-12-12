export type WifiSecurity = "WPA" | "WEP" | "nopass";

export interface WifiNetwork {
  readonly hidden: boolean;
  readonly password: string;
  readonly security: WifiSecurity;
  readonly ssid: string;
}

export interface ContactCard {
  readonly city: string;
  readonly country: string;
  readonly email: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly mobilePhone: string;
  readonly organization: string;
  readonly postalCode: string;
  readonly region: string;
  readonly street: string;
  readonly title: string;
  readonly url: string;
  readonly workPhone: string;
}

export interface CalendarEvent {
  readonly description: string;
  readonly end: number;
  readonly location: string;
  readonly start: number;
  readonly title: string;
}

function escapeWifiValue(value: string) {
  return value.replaceAll(/([\\;,:"])/gu, "\\$1");
}

export function buildWifiPayload({ hidden, password, security, ssid }: WifiNetwork) {
  const passwordField = security === "nopass" ? "" : `P:${escapeWifiValue(password)};`;
  return `WIFI:T:${security};S:${escapeWifiValue(ssid)};${passwordField}${hidden ? "H:true;" : ""};`;
}

function escapeCardText(value: string) {
  return value
    .replaceAll("\\", "\\\\")
    .replaceAll(/\r?\n/gu, "\\n")
    .replaceAll(",", "\\,")
    .replaceAll(";", "\\;");
}

export function buildContactCard(contact: ContactCard) {
  const fullName = [contact.firstName, contact.lastName].filter(Boolean).join(" ");
  const hasAddress = [
    contact.street,
    contact.city,
    contact.region,
    contact.postalCode,
    contact.country,
  ].some(Boolean);
  const lines = [
    "BEGIN:VCARD",
    "VERSION:3.0",
    `N:${escapeCardText(contact.lastName)};${escapeCardText(contact.firstName)};;;`,
    `FN:${escapeCardText(fullName || contact.organization)}`,
    contact.organization ? `ORG:${escapeCardText(contact.organization)}` : "",
    contact.title ? `TITLE:${escapeCardText(contact.title)}` : "",
    contact.mobilePhone ? `TEL;TYPE=CELL:${contact.mobilePhone.trim()}` : "",
    contact.workPhone ? `TEL;TYPE=WORK,VOICE:${contact.workPhone.trim()}` : "",
    contact.email ? `EMAIL;TYPE=INTERNET:${contact.email.trim()}` : "",
    contact.url ? `URL:${contact.url.trim()}` : "",
    hasAddress
      ? `ADR;TYPE=WORK:;;${[
          contact.street,
          contact.city,
          contact.region,
          contact.postalCode,
          contact.country,
        ]
          .map(function mapEscapeCardText(entryValue) {
            return escapeCardText(entryValue);
          })
          .join(";")}`
      : "",
    "END:VCARD",
  ];
  return lines.filter(Boolean).join("\r\n");
}

export function buildEmailPayload(to: string, subject: string, body: string) {
  const query = [
    subject ? `subject=${encodeURIComponent(subject)}` : "",
    body ? `body=${encodeURIComponent(body)}` : "",
  ]
    .filter(Boolean)
    .join("&");
  return `mailto:${to.trim()}${query ? `?${query}` : ""}`;
}

export function buildSmsPayload(phone: string, message: string) {
  return `SMSTO:${normalizePhone(phone)}:${message}`;
}

export function buildPhonePayload(phone: string) {
  return `tel:${normalizePhone(phone)}`;
}

function normalizePhone(phone: string) {
  return phone.replaceAll(/[^\d+*#]/gu, "");
}

export function buildGeoPayload(latitude: number, longitude: number): string | undefined {
  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    Math.abs(latitude) > 90 ||
    Math.abs(longitude) > 180
  ) {
    return undefined;
  }
  return `geo:${latitude},${longitude}`;
}

export function normalizeLink(url: string) {
  const trimmed = url.trim();
  if (!trimmed || /^[a-z][a-z\d+.-]*:/iu.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

function formatCalendarTime(epochMilliseconds: number) {
  return new Date(epochMilliseconds)
    .toISOString()
    .replaceAll(/[-:]/gu, "")
    .replace(/\.\d{3}/u, "");
}

export function buildEventPayload(event: CalendarEvent) {
  return [
    "BEGIN:VEVENT",
    `SUMMARY:${escapeCardText(event.title)}`,
    `DTSTART:${formatCalendarTime(event.start)}`,
    `DTEND:${formatCalendarTime(Math.max(event.start, event.end))}`,
    event.location ? `LOCATION:${escapeCardText(event.location)}` : "",
    event.description ? `DESCRIPTION:${escapeCardText(event.description)}` : "",
    "END:VEVENT",
  ]
    .filter(Boolean)
    .join("\r\n");
}
