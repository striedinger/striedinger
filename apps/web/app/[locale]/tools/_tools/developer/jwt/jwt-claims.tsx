"use client";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { JwtMessageKey } from "./jwt-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosValueRow, type IosValueStatus } from "../../../../../../components/ios/ios-value-row";
import { getDateTimeFormat, getRelativeTimeFormat } from "../../../../../../lib/intl-cache";
import { useNow } from "../../utilities/shared/use-now";
import { getRelativeTime } from "../timestamp-converter/timestamp-formats";

interface JwtClaimsProps {
  locale: string;
  messages: ToolMessages<JwtMessageKey>;
  payload: unknown;
}

const claimLabels: Readonly<Record<string, JwtMessageKey>> = {
  iss: "Issuer",
  sub: "Subject",
  aud: "Audience",
  exp: "Expires",
  nbf: "Not before",
  iat: "Issued at",
  jti: "JWT ID",
  auth_time: "Authenticated at",
  azp: "Authorized party",
  scope: "Scope",
  nonce: "Nonce",
};

const timeClaims = new Set(["exp", "nbf", "iat", "auth_time"]);
const maximumClaims = 200;

function formatValue(value: unknown) {
  return typeof value === "string" ? value : JSON.stringify(value);
}

/** The payload's claims, with registered names explained and times shown as dates. */
export function JwtClaims({ locale, messages, payload }: JwtClaimsProps) {
  const now = useNow(1_000);
  if (typeof payload !== "object" || payload === null || Array.isArray(payload)) return null;
  const entries = Object.entries(payload).slice(0, maximumClaims);
  const dateFormat = getDateTimeFormat(locale, { dateStyle: "medium", timeStyle: "medium" });
  const relativeFormat = getRelativeTimeFormat(locale, { numeric: "auto" });
  const expiresAt = (payload as Record<string, unknown>)["exp"];
  const notBefore = (payload as Record<string, unknown>)["nbf"];
  let validity: { status: IosValueStatus; text: string } | null = null;
  if (now > 0 && (typeof expiresAt === "number" || typeof notBefore === "number")) {
    if (typeof expiresAt === "number" && expiresAt * 1_000 <= now) {
      validity = { status: "negative", text: messages.Expired };
    } else if (typeof notBefore === "number" && notBefore * 1_000 > now) {
      validity = { status: "warning", text: messages["Not yet valid"] };
    } else {
      validity = { status: "positive", text: messages.Valid };
    }
  }

  return (
    <IosListSection className="px-0" header={messages.Claims}>
      {validity ? (
        <IosValueRow label={messages.Token} value={validity.text} status={validity.status} />
      ) : null}
      {entries.map(function renderClaim([name, value]) {
        const labelKey = claimLabels[name];
        const label = labelKey ? `${name} · ${messages[labelKey]}` : name;
        if (timeClaims.has(name) && typeof value === "number" && Number.isFinite(value)) {
          const date = new Date(value * 1_000);
          const relative = getRelativeTime(value * 1_000, now);
          const relativeText = now
            ? ` (${relativeFormat.format(relative.value, relative.unit)})`
            : "";
          const isPast = value * 1_000 <= now;
          let status: IosValueStatus | undefined;
          if (name === "exp" && now) status = isPast ? "negative" : "positive";
          if (name === "nbf" && now && !isPast) status = "warning";
          return (
            <IosValueRow
              key={name}
              label={label}
              monospaceLabel
              status={status}
              value={
                Number.isNaN(date.getTime())
                  ? String(value)
                  : `${dateFormat.format(date)}${relativeText}`
              }
            />
          );
        }
        return <IosValueRow key={name} label={label} monospaceLabel value={formatValue(value)} />;
      })}
    </IosListSection>
  );
}
