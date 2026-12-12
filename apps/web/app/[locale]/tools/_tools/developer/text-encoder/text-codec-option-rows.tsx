"use client";
import type * as React from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { TextEncoderMessageKey } from "./text-encoder-messages";
import type { CodecDirection, TextCodecOptions, TextScheme } from "./text-schemes";

import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { base32Variants } from "./base32";
import { byteSeparators, hexPrefixes, type ByteSeparator } from "./byte-codecs";
import { entityFormats, type EntityFormat } from "./html-entities";
import { unicodeEscapeFormats, type UnicodeEscapeFormat } from "./unicode-escapes";
import { urlVariants, type UrlVariant } from "./url-codec";

interface TextCodecOptionRowsProps {
  readonly direction: CodecDirection;
  readonly messages: ToolMessages<TextEncoderMessageKey>;
  readonly onChange: (options: TextCodecOptions) => void;
  readonly options: TextCodecOptions;
  readonly scheme: TextScheme;
}

const urlVariantLabels = {
  component: "URL component",
  uri: "Full URI",
  form: "Form value (+ for spaces)",
} as const satisfies Record<UrlVariant, TextEncoderMessageKey>;

const entityFormatLabels = {
  named: "Named",
  decimal: "Decimal",
  hex: "Hexadecimal",
} as const satisfies Record<EntityFormat, TextEncoderMessageKey>;

const separatorLabels = {
  space: "Space",
  none: "None",
  comma: "Comma",
  colon: "Colon",
  newline: "New line",
} as const satisfies Record<ByteSeparator, TextEncoderMessageKey>;

const unicodeFormatLabels: Readonly<Record<UnicodeEscapeFormat, string>> = {
  js: "JavaScript \\u00E9",
  es6: "ES2015 \\u{E9}",
  hex: "\\xE9",
  css: "CSS \\E9",
  html: "HTML &#xE9;",
  python: "Python \\U0001F600",
};

const base32VariantLabels = {
  rfc4648: "RFC 4648",
  hex: "Base32hex",
  crockford: "Crockford",
} as const;

export function TextCodecOptionRows({
  direction,
  messages,
  onChange,
  options,
  scheme,
}: TextCodecOptionRowsProps): React.JSX.Element | null {
  const isEncoding = direction === "encode";

  switch (scheme) {
    case "url":
      return (
        <ToolSelectRow
          label={messages.Variant}
          value={options.urlVariant}
          options={urlVariants.map(function createOption(value) {
            return { value, label: messages[urlVariantLabels[value]] };
          })}
          onChange={function updateVariant(urlVariant) {
            onChange({ ...options, urlVariant });
          }}
        />
      );
    case "html":
      return isEncoding ? (
        <>
          <ToolSelectRow
            label={messages.Style}
            value={options.entityFormat}
            options={entityFormats.map(function createOption(value) {
              return { value, label: messages[entityFormatLabels[value]] };
            })}
            onChange={function updateFormat(entityFormat) {
              onChange({ ...options, entityFormat });
            }}
          />
          <IosSwitchRow
            label={messages["Encode all non-ASCII characters"]}
            checked={options.entityAllNonAscii}
            onCheckedChange={function updateScope(entityAllNonAscii) {
              onChange({ ...options, entityAllNonAscii });
            }}
          />
        </>
      ) : null;
    case "hex":
    case "binary":
    case "decimal":
    case "octal":
      return isEncoding ? (
        <>
          <ToolSelectRow
            label={messages.Separator}
            value={options.bytes.separator}
            options={byteSeparators
              .filter(function allowsSeparator(value) {
                return value !== "none" || scheme === "hex" || scheme === "binary";
              })
              .map(function createOption(value) {
                return { value, label: messages[separatorLabels[value]] };
              })}
            onChange={function updateSeparator(separator) {
              onChange({ ...options, bytes: { ...options.bytes, separator } });
            }}
          />
          {scheme === "hex" ? (
            <>
              <ToolSelectRow
                label={messages.Prefix}
                value={options.bytes.prefix}
                options={hexPrefixes.map(function createOption(value) {
                  return { value, label: value === "none" ? messages.None : value };
                })}
                onChange={function updatePrefix(prefix) {
                  onChange({ ...options, bytes: { ...options.bytes, prefix } });
                }}
              />
              <IosSwitchRow
                label={messages.Uppercase}
                checked={options.bytes.uppercase}
                onCheckedChange={function updateCase(uppercase) {
                  onChange({ ...options, bytes: { ...options.bytes, uppercase } });
                }}
              />
            </>
          ) : null}
        </>
      ) : null;
    case "unicode":
      return isEncoding ? (
        <>
          <ToolSelectRow
            label={messages.Syntax}
            value={options.unicodeFormat}
            options={unicodeEscapeFormats.map(function createOption(value) {
              return { value, label: unicodeFormatLabels[value] };
            })}
            onChange={function updateFormat(unicodeFormat) {
              onChange({ ...options, unicodeFormat });
            }}
          />
          <IosSwitchRow
            label={messages["Escape ASCII characters too"]}
            checked={options.unicodeEscapeAscii}
            onCheckedChange={function updateEscapeAscii(unicodeEscapeAscii) {
              onChange({ ...options, unicodeEscapeAscii });
            }}
          />
        </>
      ) : null;
    case "base32":
      return (
        <>
          <ToolSelectRow
            label={messages.Alphabet}
            value={options.base32Variant}
            options={base32Variants.map(function createOption(value) {
              return { value, label: base32VariantLabels[value] };
            })}
            onChange={function updateVariant(base32Variant) {
              onChange({ ...options, base32Variant });
            }}
          />
          {isEncoding && options.base32Variant !== "crockford" ? (
            <IosSwitchRow
              label={messages.Padding}
              checked={options.base32Padding}
              onCheckedChange={function updatePadding(base32Padding) {
                onChange({ ...options, base32Padding });
              }}
            />
          ) : null}
        </>
      );
    case "code-points":
    case "rot13":
    case "rot47":
    case "morse":
    case "quoted-printable":
      return null;
    default:
      throw new RangeError("Unexpected scheme");
  }
}
