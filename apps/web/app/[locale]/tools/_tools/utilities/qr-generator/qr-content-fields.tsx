"use client";
import type * as React from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { QrContentType, QrFields } from "./qr-content";
import type { QrGeneratorMessageKey } from "./qr-generator-messages";
import type { ContactCard, WifiSecurity } from "./qr-payloads";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";

interface QrContentFieldsProps {
  readonly fields: QrFields;
  readonly messages: ToolMessages<QrGeneratorMessageKey>;
  readonly onChange: (fields: QrFields) => void;
  readonly type: QrContentType;
}

const contactFields = [
  ["firstName", "First name", "text"],
  ["lastName", "Last name", "text"],
  ["organization", "Organization", "text"],
  ["title", "Job title", "text"],
  ["mobilePhone", "Mobile phone", "tel"],
  ["workPhone", "Work phone", "tel"],
  ["email", "Email", "email"],
  ["url", "Website", "url"],
  ["street", "Street", "text"],
  ["city", "City", "text"],
  ["region", "State or region", "text"],
  ["postalCode", "Postal code", "text"],
  ["country", "Country", "text"],
] as const satisfies readonly (readonly [
  keyof ContactCard,
  QrGeneratorMessageKey,
  "text" | "tel" | "email" | "url",
])[];

export function QrContentFields({
  fields,
  messages,
  onChange,
  type,
}: QrContentFieldsProps): React.JSX.Element {
  function update<Key extends keyof QrFields>(key: Key, value: QrFields[Key]) {
    onChange({ ...fields, [key]: value });
  }

  switch (type) {
    case "url":
      return (
        <IosListSection className="px-0">
          <ToolTextInputRow
            type="url"
            label={messages["Website address"]}
            value={fields.url}
            placeholder="https://"
            onChange={function updateUrl(url) {
              update("url", url);
            }}
          />
        </IosListSection>
      );
    case "text":
      return (
        <ToolTextPane
          heading={messages.Text}
          size="sm"
          value={fields.text}
          maxLength={4_000}
          placeholder={messages["Type or paste text"]}
          onChange={function updateText(text) {
            update("text", text);
          }}
        />
      );
    case "wifi":
      return (
        <IosListSection className="px-0">
          <ToolTextInputRow
            label={messages["Network name"]}
            value={fields.wifi.ssid}
            onChange={function updateSsid(ssid) {
              update("wifi", { ...fields.wifi, ssid });
            }}
          />
          <ToolSelectRow<WifiSecurity>
            label={messages.Security}
            value={fields.wifi.security}
            options={[
              { value: "WPA", label: messages["WPA/WPA2/WPA3"] },
              { value: "WEP", label: messages.WEP },
              { value: "nopass", label: messages["No password"] },
            ]}
            onChange={function updateSecurity(security) {
              update("wifi", { ...fields.wifi, security });
            }}
          />
          {fields.wifi.security === "nopass" ? null : (
            <ToolTextInputRow
              type="password"
              label={messages.Password}
              value={fields.wifi.password}
              onChange={function updatePassword(password) {
                update("wifi", { ...fields.wifi, password });
              }}
            />
          )}
          <IosSwitchRow
            label={messages["Hidden network"]}
            checked={fields.wifi.hidden}
            onCheckedChange={function updateHidden(hidden) {
              update("wifi", { ...fields.wifi, hidden });
            }}
          />
        </IosListSection>
      );
    case "contact":
      return (
        <IosListSection className="px-0">
          {contactFields.map(function renderField([key, labelKey, inputType]) {
            return (
              <ToolTextInputRow
                key={key}
                type={inputType}
                label={messages[labelKey]}
                value={fields.contact[key]}
                onChange={function updateContact(value) {
                  update("contact", { ...fields.contact, [key]: value });
                }}
              />
            );
          })}
        </IosListSection>
      );
    case "email":
      return (
        <>
          <IosListSection className="px-0">
            <ToolTextInputRow
              type="email"
              label={messages.To}
              value={fields.email.to}
              onChange={function updateTo(to) {
                update("email", { ...fields.email, to });
              }}
            />
            <ToolTextInputRow
              label={messages.Subject}
              value={fields.email.subject}
              onChange={function updateSubject(subject) {
                update("email", { ...fields.email, subject });
              }}
            />
          </IosListSection>
          <ToolTextPane
            heading={messages.Message}
            size="sm"
            value={fields.email.body}
            maxLength={2_000}
            onChange={function updateBody(body) {
              update("email", { ...fields.email, body });
            }}
          />
        </>
      );
    case "sms":
      return (
        <>
          <IosListSection className="px-0">
            <ToolTextInputRow
              type="tel"
              label={messages["Phone number"]}
              value={fields.sms.phone}
              onChange={function updatePhone(phone) {
                update("sms", { ...fields.sms, phone });
              }}
            />
          </IosListSection>
          <ToolTextPane
            heading={messages.Message}
            size="sm"
            value={fields.sms.message}
            maxLength={1_000}
            onChange={function updateMessage(message) {
              update("sms", { ...fields.sms, message });
            }}
          />
        </>
      );
    case "phone":
      return (
        <IosListSection className="px-0">
          <ToolTextInputRow
            type="tel"
            label={messages["Phone number"]}
            value={fields.phone}
            onChange={function updatePhone(phone) {
              update("phone", phone);
            }}
          />
        </IosListSection>
      );
    case "geo":
      return (
        <IosListSection className="px-0">
          <ToolTextInputRow
            label={messages.Latitude}
            value={fields.geo.latitude}
            placeholder="40.7128"
            onChange={function updateLatitude(latitude) {
              update("geo", { ...fields.geo, latitude });
            }}
          />
          <ToolTextInputRow
            label={messages.Longitude}
            value={fields.geo.longitude}
            placeholder="-74.0060"
            onChange={function updateLongitude(longitude) {
              update("geo", { ...fields.geo, longitude });
            }}
          />
        </IosListSection>
      );
    case "event":
      return (
        <>
          <IosListSection className="px-0">
            <ToolTextInputRow
              label={messages.Title}
              value={fields.event.title}
              onChange={function updateTitle(title) {
                update("event", { ...fields.event, title });
              }}
            />
            <ToolTextInputRow
              type="datetime-local"
              label={messages.Starts}
              value={fields.event.start}
              onChange={function updateStart(start) {
                update("event", { ...fields.event, start });
              }}
            />
            <ToolTextInputRow
              type="datetime-local"
              label={messages.Ends}
              value={fields.event.end}
              onChange={function updateEnd(end) {
                update("event", { ...fields.event, end });
              }}
            />
            <ToolTextInputRow
              label={messages.Location}
              value={fields.event.location}
              onChange={function updateLocation(location) {
                update("event", { ...fields.event, location });
              }}
            />
          </IosListSection>
          <ToolTextPane
            heading={messages.Description}
            size="sm"
            value={fields.event.description}
            maxLength={1_000}
            onChange={function updateDescription(description) {
              update("event", { ...fields.event, description });
            }}
          />
        </>
      );
    default:
      throw new RangeError("Unexpected type");
  }
}
