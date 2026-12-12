import { isRecord } from "../../../lib/values";
import { getImageDescriptionOptions } from "./image-description-options";

export interface ImageDescription {
  readonly altText: string;
  readonly fileStem: string;
}

const descriptionSchema = {
  type: "object",
  properties: { altText: { type: "string" }, fileName: { type: "string" } },
  required: ["altText", "fileName"],
};

export async function describeImage<
  Props extends {
    readonly monitor: (monitor: AICreateMonitor) => void;
    readonly signal: AbortSignal;
  },
>(image: Blob, locale: string, { monitor, signal }: Readonly<Props>): Promise<ImageDescription> {
  const session = await LanguageModel.create({
    ...getImageDescriptionOptions(locale),
    monitor,
    signal,
  });
  try {
    const language = new Intl.DisplayNames(["en"], { type: "language" }).of(locale) ?? "English";
    const response = await session.prompt(
      [
        {
          role: "user",
          content: [
            {
              type: "text",
              value: `Write alt text for this image in ${language}: one or two plain sentences describing what matters for someone who cannot see it, without starting with "Image of". Also suggest a short descriptive file name of two to five English words.`,
            },
            { type: "image", value: image },
          ],
        },
      ],
      { responseConstraint: descriptionSchema, signal },
    );
    const result: unknown = JSON.parse(response);
    if (
      !isRecord(result) ||
      typeof result["altText"] !== "string" ||
      typeof result["fileName"] !== "string"
    )
      throw new TypeError("Unexpected model response");
    const { altText, fileName } = result;
    return { altText: altText.trim(), fileStem: toFileStem(fileName) };
  } finally {
    session.destroy();
  }
}

export interface ImageTextTranslation {
  readonly text: string;
  readonly translation: string;
}

const textTranslationSchema = {
  type: "object",
  properties: {
    hasText: { type: "boolean" },
    text: { type: "string" },
    translation: { type: "string" },
  },
  required: ["hasText", "text", "translation"],
};

export async function translateImageText<
  Props extends {
    readonly monitor: (monitor: AICreateMonitor) => void;
    readonly signal: AbortSignal;
  },
>(
  image: Blob,
  locale: string,
  { monitor, signal }: Readonly<Props>,
): Promise<ImageTextTranslation> {
  const session = await LanguageModel.create({
    ...getImageDescriptionOptions(locale),
    monitor,
    signal,
  });
  try {
    const language = new Intl.DisplayNames(["en"], { type: "language" }).of(locale) ?? "English";
    const response = await session.prompt(
      [
        {
          role: "user",
          content: [
            {
              type: "text",
              value: `Find the written text in this image, such as signs, labels, or menus. If there is none, set hasText to false and leave the other fields empty. Otherwise copy the text exactly as written into "text", keeping line breaks, and translate it into ${language} in "translation".`,
            },
            { type: "image", value: image },
          ],
        },
      ],
      { responseConstraint: textTranslationSchema, signal },
    );
    const result: unknown = JSON.parse(response);
    if (
      !isRecord(result) ||
      typeof result["hasText"] !== "boolean" ||
      typeof result["text"] !== "string" ||
      typeof result["translation"] !== "string"
    )
      throw new TypeError("Unexpected model response");
    return result["hasText"] && result["text"].trim()
      ? { text: result["text"].trim(), translation: result["translation"].trim() }
      : { text: "", translation: "" };
  } finally {
    session.destroy();
  }
}

function toFileStem(name: string) {
  return (
    name
      .toLowerCase()
      .normalize("NFKD")
      .replace(/\.[a-z0-9]{2,5}$/u, "")
      .replaceAll(/[^a-z0-9]+/gu, "-")
      .replaceAll(/^-+|-+$/gu, "")
      .slice(0, 60)
      .replace(/-+$/u, "") || "image"
  );
}
