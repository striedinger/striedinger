import type { PptxElement, PptxParagraph, PptxPresentation } from "./parse-pptx";

import { hasText } from "../../../../../../lib/values";

function escapeHtml(text: string) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function safeColor(color: string | undefined) {
  return hasText(color) && /^#[\da-f]{6}$/iu.test(color) ? color : undefined;
}

function safeFont(font: string | undefined) {
  const cleaned = font?.replaceAll(/[^\p{L}\p{N} _-]/gu, "").trim();
  return hasText(cleaned) ? `"${cleaned}", ` : "";
}

function points(value: number) {
  return `${Math.round(value * 100) / 100}pt`;
}

function renderParagraphs(paragraphs: readonly PptxParagraph[], defaultSize: number) {
  return paragraphs
    .map(function renderParagraph(paragraph) {
      const runs = paragraph.runs
        .map(function renderRun(run) {
          if (run.text === "\n") return "<br>";
          const styles = [
            run.size === undefined ? "" : `font-size:${points(run.size)}`,
            run.bold ? "font-weight:700" : "",
            run.italic ? "font-style:italic" : "",
            run.underline ? "text-decoration:underline" : "",
            hasText(safeColor(run.color)) ? `color:${safeColor(run.color)}` : "",
            hasText(run.font) ? `font-family:${safeFont(run.font)}inherit` : "",
          ].filter(Boolean);
          return `<span style="${styles.join(";")}">${escapeHtml(run.text)}</span>`;
        })
        .join("");
      const firstSize = paragraph.runs.find(function hasSize(run) {
        return run.size !== undefined;
      })?.size;
      const indent = paragraph.level * 18;
      const bullet = hasText(paragraph.bullet)
        ? `<span class="bullet">${escapeHtml(paragraph.bullet)}</span>`
        : "";
      return `<p style="text-align:${paragraph.align};padding-left:${points(indent + (bullet ? 18 : 0))};font-size:${points(firstSize ?? defaultSize)}">${bullet}${runs || "&#8203;"}</p>`;
    })
    .join("");
}

function boxStyle(element: PptxElement) {
  return [
    `left:${points(element.x)}`,
    `top:${points(element.y)}`,
    `width:${points(element.width)}`,
    `height:${points(element.height)}`,
    element.rotation ? `transform:rotate(${element.rotation}deg)` : "",
  ]
    .filter(Boolean)
    .join(";");
}

function renderElement(element: PptxElement) {
  switch (element.kind) {
    case "picture":
      return `<img class="element" alt="" src="${escapeHtml(element.source)}" style="${boxStyle(element)};object-fit:fill">`;
    case "table": {
      const columns = element.columnWidths
        .map(function renderColumn(width) {
          return `<col style="width:${points(width)}">`;
        })
        .join("");
      const rows = element.rows
        .map(function renderRow(row) {
          const cells = row.cells
            .map(function renderCell(cell) {
              const fill = safeColor(cell.fill);
              return `<td style="${hasText(fill) ? `background:${fill}` : ""}">${renderParagraphs(cell.paragraphs, 14)}</td>`;
            })
            .join("");
          return `<tr>${cells}</tr>`;
        })
        .join("");
      return `<table class="element" style="${boxStyle(element)}"><colgroup>${columns}</colgroup>${rows}</table>`;
    }
    case "shape": {
      const fill = safeColor(element.fill);
      const line = element.line && safeColor(element.line.color);
      const styles = [
        boxStyle(element),
        hasText(fill) ? `background:${fill}` : "",
        hasText(line) && element.line ? `border:${points(element.line.width)} solid ${line}` : "",
        element.geometry === "ellipse" ? "border-radius:50%" : "",
        element.geometry === "roundRect" ? "border-radius:8%" : "",
        `justify-content:${element.verticalAlign === "middle" ? "center" : element.verticalAlign === "bottom" ? "flex-end" : "flex-start"}`,
      ].filter(Boolean);
      return `<div class="element shape" style="${styles.join(";")}">${renderParagraphs(element.paragraphs, 18)}</div>`;
    }
    default:
      throw new RangeError("Unexpected kind");
  }
}

export function renderPptxHtml(presentation: PptxPresentation) {
  const body = presentation.slides
    .map(function renderSlide(slide) {
      const background = safeColor(slide.background) ?? "#ffffff";
      return `<section class="slide" style="background:${background}">${slide.elements.map(renderElement).join("")}</section>`;
    })
    .join("");
  const css = `.slide { position: relative; width: ${points(presentation.width)}; height: ${points(presentation.height)}; overflow: hidden; break-after: page; font-size: 18pt; line-height: 1.15; }
.slide:last-child { break-after: auto; }
.element { position: absolute; box-sizing: border-box; margin: 0; }
.shape { display: flex; flex-direction: column; padding: 3.6pt 7.2pt; overflow: hidden; }
.shape p, td p { margin: 0; position: relative; }
.bullet { position: absolute; left: 0; display: inline-block; width: 18pt; text-indent: 0; }
table.element { border-collapse: collapse; table-layout: fixed; }
table.element td { border: 1pt solid #8e8e93; padding: 3pt 5pt; }
@media screen { body { padding: 16px; background: #e5e5ea; } .slide { margin: 0 auto 16px; box-shadow: 0 1px 4px rgb(0 0 0 / 0.2); } }
@media print { body { padding: 0; } }`;
  return { body, css };
}
