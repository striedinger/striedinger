import { describe, expect, it } from "vitest";

import { id3v2Length, parseId3 } from "./id3";

function synchsafe(size: number) {
  return [(size >> 21) & 0x7f, (size >> 14) & 0x7f, (size >> 7) & 0x7f, size & 0x7f];
}

function ascii(text: string) {
  return Array.from(text, function toCode(character) {
    return character.codePointAt(0) ?? 0;
  });
}

function frame23(id: string, content: number[]) {
  const size = content.length;
  return [
    ...ascii(id),
    (size >> 24) & 0xff,
    (size >> 16) & 0xff,
    (size >> 8) & 0xff,
    size & 0xff,
    0,
    0,
    ...content,
  ];
}

function frame24(id: string, content: number[]) {
  return [...ascii(id), ...synchsafe(content.length), 0, 0, ...content];
}

function tag(major: number, frames: number[]) {
  return Uint8Array.from([...ascii("ID3"), major, 0, 0, ...synchsafe(frames.length), ...frames]);
}

function utf16WithBom(text: string) {
  const bytes = [0xff, 0xfe];
  for (const character of text) {
    const code = character.codePointAt(0) ?? 0;
    bytes.push(code & 0xff, code >> 8);
  }
  return bytes;
}

describe("parseId3", function () {
  it("reads ID3v2.3 text frames in Latin-1 and UTF-16", function () {
    const head = tag(3, [
      ...frame23("TIT2", [0, ...ascii("Song")]),
      ...frame23("TPE1", [1, ...utf16WithBom("Beyoncé")]),
      ...frame23("TCON", [0, ...ascii("(17)")]),
      ...frame23("TYER", [0, ...ascii("1999")]),
      ...frame23("COMM", [0, ...ascii("eng"), 0, ...ascii("Nice")]),
    ]);
    expect(parseId3(head)).toEqual({
      artist: "Beyoncé",
      comment: "Nice",
      genre: "Rock",
      title: "Song",
      version: "ID3v2.3",
      year: "1999",
    });
    expect(id3v2Length(head)).toBe(head.length);
  });

  it("reads ID3v2.4 UTF-8 text and cover art", function () {
    const image = [0x89, 0x50, 0x4e, 0x47];
    const tags = parseId3(
      tag(4, [
        ...frame24("TALB", [3, ...new TextEncoder().encode("Café")]),
        ...frame24("APIC", [0, ...ascii("image/png"), 0, 3, ...ascii("Front"), 0, ...image]),
      ]),
    );
    expect(tags).toMatchObject({
      album: "Café",
      picture: { data: Uint8Array.from(image), description: "Front", mimeType: "image/png" },
      version: "ID3v2.4",
    });
  });

  it("falls back to an ID3v1 tag at the end of the file", function () {
    const tail = new Uint8Array(128);
    tail.set(ascii("TAG"), 0);
    tail.set(ascii("Title"), 3);
    tail.set(ascii("Artist"), 33);
    tail.set(ascii("2001"), 93);
    tail[126] = 7;
    tail[127] = 13;
    expect(parseId3(new Uint8Array(10), tail)).toEqual({
      artist: "Artist",
      genre: "Pop",
      title: "Title",
      track: "7",
      version: "ID3v1",
      year: "2001",
    });
  });

  it("returns null without a tag", function () {
    expect(parseId3(new Uint8Array(16), new Uint8Array(128))).toBeNull();
  });
});
