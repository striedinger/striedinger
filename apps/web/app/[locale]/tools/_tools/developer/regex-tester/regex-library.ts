import type { RegexTesterMessageKey } from "./regex-tester-messages";

export interface RegexLibraryEntry {
  flags: string;
  label: RegexTesterMessageKey;
  pattern: string;
  sample: string;
}

/** Common patterns with sample text that exercises them. */
export const regexLibrary: readonly RegexLibraryEntry[] = [
  {
    label: "Email address",
    pattern: String.raw`[\w.%+-]+@[\w-]+(?:\.[\w-]+)*\.[A-Za-z]{2,}`,
    flags: "g",
    sample: "Write to ada@example.com or grace.hopper+news@mail.example.org.",
  },
  {
    label: "URL",
    pattern: String.raw`https?:\/\/[\w-]+(?:\.[\w-]+)+(?::\d+)?(?:\/[^\s?#]*)?(?:\?[^\s#]*)?(?:#\S*)?`,
    flags: "gi",
    sample: "Docs at https://example.com/docs?page=2#intro and http://localhost.dev:8080/.",
  },
  {
    label: "IPv4 address",
    pattern: String.raw`\b(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\b`,
    flags: "g",
    sample: "Gateway 192.168.1.1, DNS 8.8.8.8, invalid 256.1.1.1.",
  },
  {
    label: "IPv6 address",
    pattern: String.raw`(?:[\dA-Fa-f]{1,4}:){7}[\dA-Fa-f]{1,4}|(?:[\dA-Fa-f]{1,4}:){1,7}:|(?:[\dA-Fa-f]{1,4}:){1,6}:[\dA-Fa-f]{1,4}|::(?:[\dA-Fa-f]{1,4}:){0,5}[\dA-Fa-f]{1,4}|::`,
    flags: "g",
    sample: "Hosts 2001:0db8:85a3:0000:0000:8a2e:0370:7334 and fe80::1.",
  },
  {
    label: "Date (YYYY-MM-DD)",
    pattern: String.raw`\b(?<year>\d{4})-(?<month>0[1-9]|1[0-2])-(?<day>0[1-9]|[12]\d|3[01])\b`,
    flags: "g",
    sample: "Released 2026-03-14, patched 2026-12-01.",
  },
  {
    label: "Time (24-hour)",
    pattern: String.raw`\b(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?\b`,
    flags: "g",
    sample: "Opens 08:30, closes 17:45:00.",
  },
  {
    label: "UUID",
    pattern: String.raw`\b[\dA-Fa-f]{8}-[\dA-Fa-f]{4}-[1-8][\dA-Fa-f]{3}-[89ABab][\dA-Fa-f]{3}-[\dA-Fa-f]{12}\b`,
    flags: "g",
    sample: "Order 0190b7c2-7a4e-7cc1-9a5b-3f0e2d8c4a11 shipped.",
  },
  {
    label: "Hex color",
    pattern: String.raw`#(?:[\dA-Fa-f]{8}|[\dA-Fa-f]{6}|[\dA-Fa-f]{3,4})\b`,
    flags: "g",
    sample: "Tint #007AFF, red #f00, translucent #00000080.",
  },
  {
    label: "Phone number",
    pattern: String.raw`\+?\d{1,3}[\s.-]?\(?\d{1,4}\)?(?:[\s.-]?\d{2,4}){2,3}`,
    flags: "g",
    sample: "Call +1 (555) 010-4477 or +44 20 7946 0958.",
  },
  {
    label: "US ZIP code",
    pattern: String.raw`\b\d{5}(?:-\d{4})?\b`,
    flags: "g",
    sample: "Mail to 94103 or 10001-1234.",
  },
  {
    label: "UK postcode",
    pattern: String.raw`\b[A-Z]{1,2}\d[A-Z\d]? ?\d[A-Z]{2}\b`,
    flags: "gi",
    sample: "Offices in SW1A 1AA and M1 1AE.",
  },
  {
    label: "Canadian postal code",
    pattern: String.raw`\b[ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTV-Z] ?\d[ABCEGHJ-NPRSTV-Z]\d\b`,
    flags: "gi",
    sample: "Ship to K1A 0B1 or M5V3L9.",
  },
  {
    label: "Slug",
    pattern: String.raw`^[a-z\d]+(?:-[a-z\d]+)*$`,
    flags: "gm",
    sample: "hello-world\nmy-first-post\nNot A Slug",
  },
  {
    label: "Semantic version",
    pattern: String.raw`\bv?(?<major>0|[1-9]\d*)\.(?<minor>0|[1-9]\d*)\.(?<patch>0|[1-9]\d*)(?:-(?<prerelease>[\dA-Za-z-]+(?:\.[\dA-Za-z-]+)*))?(?:\+(?<build>[\dA-Za-z-]+(?:\.[\dA-Za-z-]+)*))?\b`,
    flags: "g",
    sample: "Upgrade from 1.4.2 to v2.0.0-rc.1+build.7.",
  },
  {
    label: "Credit card number",
    pattern: String.raw`\b(?:\d[ -]?){12,18}\d\b`,
    flags: "g",
    sample: "Test card 4242 4242 4242 4242 or 5555-5555-5555-4444.",
  },
  {
    label: "HTML tag",
    pattern: String.raw`<\/?(?<tag>[a-z][\da-z-]*)(?:\s[^>]*)?>`,
    flags: "gi",
    sample: '<p class="lead">Hello <strong>world</strong></p>',
  },
  {
    label: "Number",
    pattern: String.raw`[+-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?(?:[eE][+-]?\d+)?`,
    flags: "g",
    sample: "Totals: 42, -3.5, 1,250,000 and 6.02e23.",
  },
  {
    label: "Repeated word",
    pattern: String.raw`\b(\w+)\s+\1\b`,
    flags: "gi",
    sample: "This is is a test of the the repeated word finder.",
  },
];
