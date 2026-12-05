import { describe, expect, it } from "vitest";

import { encodeIco } from "./encode-ico";
import {
  androidIconFiles,
  createHeadSnippet,
  createIosContentsJson,
  createWebManifest,
  iosIconFiles,
} from "./favicon-files";

describe("encodeIco", function () {
  it("writes a directory that points at each PNG", function () {
    const images = [
      { size: 16, png: new Uint8Array([1, 2, 3]) },
      { size: 256, png: new Uint8Array([4, 5]) },
    ];
    const ico = encodeIco(images);
    const view = new DataView(ico.buffer);
    expect([view.getUint16(0, true), view.getUint16(2, true), view.getUint16(4, true)]).toEqual([
      0, 1, 2,
    ]);
    expect(ico[6]).toBe(16);
    expect(ico[22]).toBe(0);
    expect(view.getUint16(10, true)).toBe(1);
    expect(view.getUint16(12, true)).toBe(32);
    expect(view.getUint32(14, true)).toBe(3);
    expect(view.getUint32(18, true)).toBe(38);
    expect(view.getUint32(34, true)).toBe(41);
    expect(Array.from(ico.subarray(38))).toEqual([1, 2, 3, 4, 5]);
  });

  it("rejects sizes an ICO cannot describe", function () {
    expect(function encodeTooLarge() {
      return encodeIco([{ size: 512, png: new Uint8Array() }]);
    }).toThrow(RangeError);
  });
});

describe("icon sets", function () {
  it("lists each iOS pixel size once, up to the 1024 marketing icon", function () {
    const sizes = iosIconFiles.map(function selectSize(file) {
      return file.size;
    });
    expect(sizes).toEqual([20, 29, 40, 58, 60, 76, 80, 87, 120, 152, 167, 180, 1024]);
    const contents = JSON.parse(createIosContentsJson()) as { images: { filename: string }[] };
    const files = new Set(
      iosIconFiles.map(function selectName(file) {
        return file.path.split("/").at(-1);
      }),
    );
    expect(
      contents.images.every(function hasFile(image) {
        return files.has(image.filename);
      }),
    ).toBe(true);
  });

  it("covers every Android launcher density", function () {
    expect(
      androidIconFiles.map(function selectPath(file) {
        return `${file.path}@${file.size}`;
      }),
    ).toContain("android/mipmap-xxxhdpi/ic_launcher.png@192");
  });

  it("writes a manifest with a maskable icon and a head snippet", function () {
    const manifest = JSON.parse(
      createWebManifest({
        name: "Acme",
        shortName: "",
        themeColor: "#112233",
        backgroundColor: "#ffffff",
      }),
    ) as { icons: { purpose?: string }[]; short_name: string };
    expect(manifest.short_name).toBe("Acme");
    expect(manifest.icons.at(-1)?.purpose).toBe("maskable");
    expect(createHeadSnippet({ hasSvg: true, themeColor: "#112233" })).toContain(
      'type="image/svg+xml"',
    );
  });
});
