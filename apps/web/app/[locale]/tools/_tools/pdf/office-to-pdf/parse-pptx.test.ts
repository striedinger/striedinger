/** @vitest-environment jsdom */
import { describe, expect, it } from "vitest";

import type { PptxElement } from "./parse-pptx";

import { adjustLuminance, parsePptx } from "./parse-pptx";
import { renderPptxHtml } from "./render-pptx-html";

const namespaces =
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';

function relationships(entries: string) {
  return `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${entries}</Relationships>`;
}

function createPresentation(slideTree: string, slideRelationships = "") {
  const encoder = new TextEncoder();
  const files: Record<string, string> = {
    "ppt/presentation.xml": `<p:presentation ${namespaces}><p:sldIdLst><p:sldId id="256" r:id="rId2"/></p:sldIdLst><p:sldSz cx="12192000" cy="6858000"/></p:presentation>`,
    "ppt/_rels/presentation.xml.rels": relationships(
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide1.xml"/>',
    ),
    "ppt/theme/theme1.xml": `<a:theme ${namespaces}><a:themeElements><a:clrScheme name="Office"><a:dk1><a:sysClr val="windowText" lastClr="000000"/></a:dk1><a:lt1><a:sysClr val="window" lastClr="FFFFFF"/></a:lt1><a:accent1><a:srgbClr val="4472C4"/></a:accent1></a:clrScheme></a:themeElements></a:theme>`,
    "ppt/slides/slide1.xml": `<p:sld ${namespaces}><p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="FFF2CC"/></a:solidFill></p:bgPr></p:bg><p:spTree>${slideTree}</p:spTree></p:cSld></p:sld>`,
    "ppt/slides/_rels/slide1.xml.rels": relationships(slideRelationships),
  };
  const bytes: Record<string, Uint8Array> = {};
  for (const [path, text] of Object.entries(files)) bytes[path] = encoder.encode(text);
  bytes["ppt/media/image1.png"] = new Uint8Array([137, 80, 78, 71]);
  return bytes;
}

const textBox = `<p:sp><p:nvSpPr><p:cNvPr id="2" name="Text"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm rot="5400000"><a:off x="127000" y="254000"/><a:ext cx="1270000" cy="635000"/></a:xfrm><a:prstGeom prst="ellipse"/><a:solidFill><a:schemeClr val="accent1"/></a:solidFill></p:spPr><p:txBody><a:bodyPr anchor="ctr"/><a:p><a:pPr algn="ctr"><a:buChar char="•"/></a:pPr><a:r><a:rPr sz="2400" b="1"><a:solidFill><a:srgbClr val="FF0000"/></a:solidFill><a:latin typeface="Georgia"/></a:rPr><a:t>Hello &lt;world&gt;</a:t></a:r></a:p><a:p><a:pPr lvl="1"><a:buAutoNum type="arabicPeriod"/></a:pPr><a:r><a:t>First</a:t></a:r></a:p></p:txBody></p:sp>`;

describe("parsePptx", function () {
  it("reads the slide size, background, and a text box with its formatting", function () {
    const presentation = parsePptx(createPresentation(textBox));
    expect(presentation.width).toBe(960);
    expect(presentation.height).toBe(540);
    const [slide] = presentation.slides;
    expect(slide?.background).toBe("#fff2cc");
    const shape = slide?.elements[0];
    expect(shape).toMatchObject({
      fill: "#4472c4",
      geometry: "ellipse",
      height: 50,
      kind: "shape",
      rotation: 90,
      verticalAlign: "middle",
      width: 100,
      x: 10,
      y: 20,
    });
    const { paragraphs } = shape as Extract<PptxElement, { kind: "shape" }>;
    expect(paragraphs[0]).toEqual({
      align: "center",
      bullet: "•",
      level: 0,
      runs: [
        {
          bold: true,
          color: "#ff0000",
          font: "Georgia",
          italic: false,
          size: 24,
          text: "Hello <world>",
          underline: false,
        },
      ],
    });
    expect(paragraphs[1]?.bullet).toBe("1.");
    expect(paragraphs[1]?.level).toBe(1);
  });

  it("resolves pictures through the slide's relationships", function () {
    const picture = `<p:pic><p:nvPicPr><p:cNvPr id="3" name="Picture"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId5"/></p:blipFill><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="254000" cy="127000"/></a:xfrm></p:spPr></p:pic>`;
    const presentation = parsePptx(
      createPresentation(
        picture,
        '<Relationship Id="rId5" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/image1.png"/>',
      ),
    );
    expect(presentation.slides[0]?.elements[0]).toMatchObject({
      height: 10,
      kind: "picture",
      source: "data:image/png;base64,iVBORw==",
      width: 20,
    });
  });

  it("places shapes inside a scaled group", function () {
    const group = `<p:grpSp><p:nvGrpSpPr><p:cNvPr id="4" name="Group"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="1270000" y="0"/><a:ext cx="1270000" cy="1270000"/><a:chOff x="0" y="0"/><a:chExt cx="2540000" cy="2540000"/></a:xfrm></p:grpSpPr><p:sp><p:nvSpPr><p:cNvPr id="5" name="Box"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="254000" y="254000"/><a:ext cx="254000" cy="254000"/></a:xfrm></p:spPr></p:sp></p:grpSp>`;
    expect(parsePptx(createPresentation(group)).slides[0]?.elements[0]).toMatchObject({
      height: 10,
      width: 10,
      x: 110,
      y: 10,
    });
  });

  it("skips parts that declare a DTD, whose entities could expand without bound", function () {
    const files = createPresentation(textBox);
    const slide = new TextDecoder().decode(files["ppt/slides/slide1.xml"]);
    files["ppt/slides/slide1.xml"] = new TextEncoder().encode(
      `<!DOCTYPE p:sld [<!ENTITY a "aaaaaaaaaa">]>${slide}`,
    );
    expect(parsePptx(files).slides).toEqual([]);
  });

  it("rejects files that are not presentations", function () {
    expect(function parseEmpty() {
      return parsePptx({});
    }).toThrow("This is not a PowerPoint presentation.");
  });
});

describe("adjustLuminance", function () {
  it("lightens and darkens theme colors", function () {
    expect(adjustLuminance("#000000", 1, 0.5)).toBe("#808080");
    expect(adjustLuminance("#ffffff", 0.5, 0)).toBe("#808080");
  });
});

describe("renderPptxHtml", function () {
  it("escapes slide text and sizes each slide for printing", function () {
    const { body, css } = renderPptxHtml(parsePptx(createPresentation(textBox)));
    expect(body).toContain("Hello &lt;world&gt;");
    expect(body).not.toContain("<world>");
    expect(css).toContain("width: 960pt");
  });
});
