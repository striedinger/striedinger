export type WifiSecurity = "WPA" | "WEP" | "nopass";

export interface WifiNetwork {
  hidden: boolean;
  password: string;
  security: WifiSecurity;
  ssid: string;
}

export interface ContactCard {
  city: string;
  country: string;
  email: string;
  firstName: string;
  lastName: string;
  mobilePhone: string;
  organization: string;
  postalCode: string;
  region: string;
  street: string;
  title: string;
  url: string;
  workPhone: string;
}

export interface CalendarEvent {
  description: string;
  /** Epoch milliseconds. */
  end: number;
  location: string;
  /** Epoch milliseconds. */
  start: number;
  title: string;
}

/** Escapes the characters the Wi-Fi QR format reserves: `\ ; , : "`. */
export function escapeWifiValue(value: string) {
  return value.replaceAll(/([\\;,:"])/g, "\\$1");
}

/** The `WIFI:` payload that phone cameras offer to join. */
export function buildWifiPayload({ hidden, password, security, ssid }: WifiNetwork) {
  const passwordField = security === "nopass" ? "" : `P:${escapeWifiValue(password)};`;
  return `WIFI:T:${security};S:${escapeWifiValue(ssid)};${passwordField}${hidden ? "H:true;" : ""};`;
}

/** Escapes text for vCard and iCalendar values: backslashes, separators, and line breaks. */
function escapeCardText(value: string) {
  return value
    .replaceAll("\\", "\\\\")
    .replaceAll(/\r?\n/g, "\\n")
    .replaceAll(",", "\\,")
    .replaceAll(";", "\\;");
}

/** A vCard 3.0 contact. Empty fields are left out. */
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
      ? `ADR;TYPE=WORK:;;${[contact.street, contact.city, contact.region, contact.postalCode, contact.country].map(escapeCardText).join(";")}`
      : "",
    "END:VCARD",
  ];
  return lines.filter(Boolean).join("\r\n");
}

/** A `mailto:` link with an optional subject and body. */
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
  return phone.replaceAll(/[^\d+*#]/g, "");
}

/** A `geo:` location, or `undefined` when the coordinates are out of range. */
export function buildGeoPayload(latitude: number, longitude: number) {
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

/** Adds `https://` to a link typed without a scheme. */
export function normalizeLink(url: string) {
  const trimmed = url.trim();
  if (!trimmed || /^[a-z][a-z\d+.-]*:/i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

function formatCalendarTime(epochMilliseconds: number) {
  return new Date(epochMilliseconds)
    .toISOString()
    .replaceAll(/[-:]/g, "")
    .replace(/\.\d{3}/, "");
}

/** An iCalendar `VEVENT` that phone cameras offer to add to the calendar. */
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
