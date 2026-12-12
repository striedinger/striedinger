"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { FontPairingMessageKey } from "./font-pairing-messages";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { CodeOutput } from "../shared/code-output";
import { fontStackLabels, fontStacks, getFontStack, type FontStackId } from "../shared/font-stacks";
import {
  getDetectedFamilies,
  getNoDetectedFamilies,
  subscribeToNothing,
} from "./detect-local-fonts";
import {
  fontPairings,
  formatPairingCss,
  getFontFamily,
  getFontNameFromFile,
  type FontChoice,
  type FontPairingId,
  type TextStyle,
} from "./font-pairing";
import { FontRoleSection, type FontRoleLabels } from "./font-role-section";

interface FontPairingToolProps {
  readonly messages: ToolMessages<FontPairingMessageKey>;
}

interface LocalFontData {
  readonly family: string;
}

type QueryLocalFonts = () => Promise<readonly LocalFontData[]>;

interface UploadedFont {
  readonly face: FontFace;
  readonly family: string;
  readonly fileName: string;
  readonly id: string;
  readonly name: string;
}

const pairingLabels = {
  editorial: "Editorial",
  product: "Product",
  bookish: "Bookish",
  contemporary: "Contemporary",
  technical: "Technical",
  friendly: "Friendly",
  industrial: "Industrial",
  newspaper: "Newspaper",
  elegant: "Elegant",
  playful: "Playful",
} as const satisfies Record<FontPairingId, FontPairingMessageKey>;

const maxFontFileBytes = 30 * 1024 * 1024;

function getQueryLocalFonts() {
  return window.queryLocalFonts;
}

function canQueryLocalFonts() {
  return getQueryLocalFonts() !== undefined;
}

function cannotQueryLocalFonts() {
  return false;
}

export function FontPairingTool({ messages }: FontPairingToolProps): React.JSX.Element {
  const [pairingId, setPairingId] = useState<FontPairingId>("editorial");
  const [headingValue, setHeadingValue] = useState("stack:didone");
  const [bodyValue, setBodyValue] = useState("stack:transitional");
  const [headingStyle, setHeadingStyle] = useState<TextStyle>({
    size: 44,
    weight: 700,
    lineHeight: 1.1,
  });
  const [bodyStyle, setBodyStyle] = useState<TextStyle>({ size: 18, weight: 400, lineHeight: 1.6 });
  const [installedFamilies, setInstalledFamilies] = useState<readonly string[]>([]);
  const [uploads, setUploads] = useState<readonly UploadedFont[]>([]);
  const [loadError, setLoadError] = useState(false);
  const uploadsRef = useRef<readonly UploadedFont[]>([]);
  const detectedFamilies = useSyncExternalStore(
    subscribeToNothing,
    getDetectedFamilies,
    getNoDetectedFamilies,
  );
  const isLocalFontAccessSupported = useSyncExternalStore(
    subscribeToNothing,
    canQueryLocalFonts,
    cannotQueryLocalFonts,
  );

  useEffect(function removeFontsOnUnmount() {
    return function removeFonts() {
      for (const upload of uploadsRef.current) document.fonts.delete(upload.face);
    };
  }, []);

  function resolveChoice(value: string): FontChoice {
    const separator = value.indexOf(":");
    const kind = value.slice(0, separator);
    const key = value.slice(separator + 1);
    if (kind === "local") return { kind: "local", family: key };
    if (kind === "upload") {
      const upload = uploads.find(function isUpload<EntryType extends UploadedFont>(
        entry: Readonly<EntryType>,
      ) {
        return entry.id === key;
      });
      if (upload)
        return {
          kind: "upload",
          family: upload.family,
          name: upload.name,
          fileName: upload.fileName,
        };
    }
    const stack = fontStacks.find(function isStack(entry) {
      return entry.id === key;
    });
    return { kind: "stack", id: stack?.id ?? "system" };
  }

  function previewFamily(value: string) {
    const choice = resolveChoice(value);
    return choice.kind === "upload"
      ? `"${choice.family}", system-ui, sans-serif`
      : getFontFamily(choice);
  }

  async function loadFontFile(file: File, role: "heading" | "body") {
    setLoadError(false);
    try {
      if (file.size > maxFontFileBytes) throw new Error("Font file too large");
      const id = crypto.randomUUID();
      const family = `user-font-${id}`;
      const face = new FontFace(family, await file.arrayBuffer());
      await face.load();
      document.fonts.add(face);
      const upload = {
        id,
        family,
        face,
        fileName: file.name,
        name: getFontNameFromFile(file.name),
      };
      const nextUploads = [...uploads, upload];
      uploadsRef.current = nextUploads;
      setUploads(nextUploads);
      if (role === "heading") setHeadingValue(`upload:${id}`);
      else setBodyValue(`upload:${id}`);
    } catch {
      setLoadError(true);
    }
  }

  async function showInstalledFonts() {
    const queryLocalFonts = getQueryLocalFonts();
    if (!queryLocalFonts) return;
    try {
      const fonts = await queryLocalFonts();
      setInstalledFamilies(
        [
          ...new Set(
            fonts.map(function getFamily(font) {
              return font.family;
            }),
          ),
        ].toSorted(),
      );
    } catch {}
  }

  const localFamilies = [...new Set([...detectedFamilies, ...installedFamilies])];
  const fontOptions = [
    ...fontStacks.map(function createStackOption(entry) {
      return { value: `stack:${entry.id}`, label: messages[fontStackLabels[entry.id]] };
    }),
    ...localFamilies.map(function createLocalOption(family) {
      return { value: `local:${family}`, label: `${family} · ${messages["On this device"]}` };
    }),
    ...uploads.map(function createUploadOption<UploadType extends UploadedFont>(
      upload: Readonly<UploadType>,
    ) {
      return { value: `upload:${upload.id}`, label: `${upload.name} · ${messages["Your fonts"]}` };
    }),
  ];
  const labels: FontRoleLabels = {
    font: messages.Font,
    size: messages.Size,
    weight: messages.Weight,
    lineHeight: messages["Line height"],
    load: messages["Load Font File"],
  };
  const headingFamily = previewFamily(headingValue);
  const bodyFamily = previewFamily(bodyValue);
  const css = formatPairingCss(
    resolveChoice(headingValue),
    headingStyle,
    resolveChoice(bodyValue),
    bodyStyle,
  );

  function applyPairing(
    id: FontPairingId,
    heading: FontStackId,
    body: FontStackId,
    headingWeight: number,
  ) {
    setPairingId(id);
    setHeadingValue(`stack:${heading}`);
    setBodyValue(`stack:${body}`);
    setHeadingStyle({ ...headingStyle, weight: headingWeight });
  }

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-2" aria-label={messages.Pairings}>
        <Text as="h2" className="px-5 text-ios-subheadline font-semibold text-ios-secondary-label">
          {messages.Pairings}
        </Text>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {fontPairings.map(function renderPairing(pairing) {
            const isSelected = pairing.id === pairingId;
            return (
              <button
                key={pairing.id}
                type="button"
                aria-pressed={isSelected}
                className={cn(
                  "flex flex-col gap-1 rounded-ios-lg bg-ios-grouped-cell p-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-ios-tint active:opacity-70",
                  isSelected && "ring-2 ring-ios-tint",
                )}
                onClick={function selectPairing() {
                  applyPairing(pairing.id, pairing.heading, pairing.body, pairing.headingWeight);
                }}
              >
                <span
                  className="text-2xl leading-tight text-ios-label"
                  style={{
                    fontFamily: getFontStack(pairing.heading),
                    fontWeight: pairing.headingWeight,
                  }}
                >
                  Aa
                </span>
                <span
                  className="text-sm text-ios-secondary-label"
                  style={{ fontFamily: getFontStack(pairing.body) }}
                >
                  {messages[pairingLabels[pairing.id]]}
                </span>
              </button>
            );
          })}
        </div>
      </section>
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="flex flex-col gap-6">
          <FontRoleSection
            heading={messages.Heading}
            labels={labels}
            fontOptions={fontOptions}
            fontValue={headingValue}
            style={headingStyle}
            minSize={20}
            maxSize={96}
            onFontChange={setHeadingValue}
            onStyleChange={setHeadingStyle}
            onFile={function loadHeadingFont(file) {
              void loadFontFile(file, "heading");
            }}
          />
          <FontRoleSection
            heading={messages.Body}
            labels={labels}
            fontOptions={fontOptions}
            fontValue={bodyValue}
            style={bodyStyle}
            minSize={12}
            maxSize={28}
            onFontChange={setBodyValue}
            onStyleChange={setBodyStyle}
            onFile={function loadBodyFont(file) {
              void loadFontFile(file, "body");
            }}
          />
          {loadError ? (
            <Text role="alert" className="px-5 text-ios-footnote text-ios-red">
              {messages["This font file could not be loaded."]}
            </Text>
          ) : null}
          {isLocalFontAccessSupported ? (
            <button
              type="button"
              className={cn(iosChipButtonClassName, "self-start")}
              onClick={function requestInstalledFonts() {
                void showInstalledFonts();
              }}
            >
              {messages["Show All Installed Fonts"]}
            </button>
          ) : null}
          <Text className="px-5 text-ios-footnote text-ios-secondary-label">
            {
              messages[
                "Nothing downloads: pairings use fonts already on this device, and font files you load stay here."
              ]
            }
          </Text>
        </div>
        <div className="flex flex-col gap-6">
          <div className="flex flex-col gap-2">
            <article
              aria-label={messages.Preview}
              className="flex flex-col gap-4 rounded-ios-xl bg-ios-grouped-cell p-6 text-ios-label"
              style={{
                fontFamily: bodyFamily,
                fontSize: bodyStyle.size,
                fontWeight: bodyStyle.weight,
                lineHeight: bodyStyle.lineHeight,
              }}
            >
              <h2
                className="outline-none focus-visible:ring-2 focus-visible:ring-ios-tint/40"
                style={{
                  fontFamily: headingFamily,
                  fontSize: headingStyle.size,
                  fontWeight: headingStyle.weight,
                  lineHeight: headingStyle.lineHeight,
                }}
              >
                <span
                  contentEditable="plaintext-only"
                  ref={function initializeSample<ElementType extends HTMLSpanElement>(
                    element: Readonly<ElementType> | null,
                  ) {
                    if (element && !element.hasChildNodes())
                      element.replaceChildren(messages["The art of pairing typefaces"]);
                  }}
                />
              </h2>
              <h3
                className="text-ios-secondary-label outline-none focus-visible:ring-2 focus-visible:ring-ios-tint/40"
                style={{
                  fontFamily: headingFamily,
                  fontSize: Math.round(headingStyle.size * 0.5),
                  fontWeight: Math.max(400, headingStyle.weight - 200),
                  lineHeight: 1.3,
                }}
              >
                <span
                  contentEditable="plaintext-only"
                  ref={function initializeSample<ElementType extends HTMLSpanElement>(
                    element: Readonly<ElementType> | null,
                  ) {
                    if (element && !element.hasChildNodes())
                      element.replaceChildren(
                        messages["A heading sets the tone, and the body carries the story."],
                      );
                  }}
                />
              </h3>
              <p className="outline-none focus-visible:ring-2 focus-visible:ring-ios-tint/40">
                <span
                  contentEditable="plaintext-only"
                  ref={function initializeSample<ElementType extends HTMLSpanElement>(
                    element: Readonly<ElementType> | null,
                  ) {
                    if (element && !element.hasChildNodes())
                      element.replaceChildren(
                        messages[
                          "Good pairings contrast in structure but share proportions. A sturdy serif heading over a clean sans-serif body, or a geometric display face over a humanist text face, keeps a page lively without feeling noisy. Set body text between 16 and 20 pixels with generous line height."
                        ],
                      );
                  }}
                />
              </p>
              <blockquote
                className="border-l-4 border-ios-tint pl-4 italic outline-none focus-visible:ring-2 focus-visible:ring-ios-tint/40"
                style={{ fontFamily: headingFamily, fontSize: Math.round(bodyStyle.size * 1.25) }}
              >
                <span
                  contentEditable="plaintext-only"
                  ref={function initializeSample<ElementType extends HTMLSpanElement>(
                    element: Readonly<ElementType> | null,
                  ) {
                    if (element && !element.hasChildNodes())
                      element.replaceChildren(
                        messages[
                          "Typography is the craft of endowing human language with a durable visual form."
                        ],
                      );
                  }}
                />
              </blockquote>
            </article>
            <Text className="px-5 text-ios-footnote text-ios-secondary-label">
              {messages["Tap the text to edit it."]}
            </Text>
          </div>
          <CodeOutput
            heading="CSS"
            formatLabel={messages.Format}
            copyLabel={messages.Copy}
            copiedLabel={messages.Copied}
            size="md"
            options={[{ id: "css", label: "CSS", value: css }]}
          />
        </div>
      </div>
    </div>
  );
}

declare global {
  interface Window {
    readonly queryLocalFonts?: QueryLocalFonts;
  }
}
