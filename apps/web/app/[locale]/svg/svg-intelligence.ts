import { isRecord } from "../../../lib/values";
import { exportSvgAsPng } from "./export-svg-png";
import { inspectSvg } from "./inspect-svg";
import { getSvgDescribeOptions, getSvgEditOptions } from "./svg-intelligence-options";

const editInstructions =
  "You edit SVG documents. Apply the requested change and return the complete updated SVG document. Keep everything the request does not mention, including the root element's xmlns, width, height, and viewBox. Never add scripts, event handler attributes, or external references.";

const svgResultSchema = {
  type: "object",
  properties: { svg: { type: "string" } },
  required: ["svg"],
};

const descriptionSchema = {
  type: "object",
  properties: { description: { type: "string" }, title: { type: "string" } },
  required: ["title", "description"],
};

interface SvgRequestContext {
  readonly monitor: (monitor: AICreateMonitor) => void;
  readonly signal: AbortSignal;
}

export async function editSvgWithModel<Props extends SvgRequestContext>(
  source: string,
  request: string,
  locale: string,
  { monitor, signal }: Readonly<Props>,
) {
  const session = await LanguageModel.create({
    ...getSvgEditOptions(locale),
    initialPrompts: [{ role: "system", content: editInstructions }],
    monitor,
    signal,
  });
  try {
    const response = await session.prompt(`Request: ${request}\n\nSVG document:\n${source}`, {
      responseConstraint: svgResultSchema,
      signal,
    });
    const result: unknown = JSON.parse(response);
    if (!isRecord(result) || typeof result["svg"] !== "string")
      throw new TypeError("Unexpected model response");
    const { svg } = result;
    if (inspectSvg(svg).status !== "valid") throw new Error("The model returned invalid SVG");
    return svg.trim() + "\n";
  } finally {
    session.destroy();
  }
}

export async function describeSvgWithModel<Props extends SvgRequestContext>(
  source: string,
  locale: string,
  { width, height }: { readonly width: number | null; readonly height: number | null },
  { monitor, signal }: Readonly<Props>,
) {
  const session = await LanguageModel.create({
    ...getSvgDescribeOptions(locale),
    monitor,
    signal,
  });
  try {
    const image = await exportSvgAsPng(source, width, height);
    const language = new Intl.DisplayNames(["en"], { type: "language" }).of(locale) ?? "English";
    const response = await session.prompt(
      [
        {
          role: "user",
          content: [
            {
              type: "text",
              value: `Write a short title (at most six words) and a one-sentence description of this image for people who cannot see it. Write both in ${language}.`,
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
      typeof result["description"] !== "string" ||
      typeof result["title"] !== "string"
    )
      throw new TypeError("Unexpected model response");
    const { description, title } = result;
    return insertTitleAndDescription(source, title.trim(), description.trim());
  } finally {
    session.destroy();
  }
}

function insertTitleAndDescription(source: string, title: string, description: string) {
  const openingTag = /<svg\b[^>]*>/iu.exec(source);
  if (!openingTag) return source;
  const insertAt = openingTag.index + openingTag[0].length;
  const body = source
    .slice(insertAt)
    .replace(/^\s*<title\b[^>]*>[\s\S]*?<\/title>/iu, "")
    .replace(/^\s*<desc\b[^>]*>[\s\S]*?<\/desc>/iu, "");
  return `${source.slice(0, insertAt)}\n  <title>${escapeXml(title)}</title>\n  <desc>${escapeXml(description)}</desc>${body}`;
}

function escapeXml(text: string) {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}
