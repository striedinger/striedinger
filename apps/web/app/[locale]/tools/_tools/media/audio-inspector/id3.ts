interface Id3Picture {
  data: Uint8Array;
  description: string;
  mimeType: string;
}

export interface Id3Tags {
  album?: string;
  artist?: string;
  comment?: string;
  genre?: string;
  picture?: Id3Picture;
  title?: string;
  track?: string;
  /** `ID3v2.3`, `ID3v2.4`, `ID3v1`, and so on. */
  version: string;
  year?: string;
}

type TextField = "album" | "artist" | "genre" | "title" | "track" | "year";

const textFrames: Readonly<Record<string, TextField>> = {
  TAL: "album",
  TALB: "album",
  TCO: "genre",
  TCON: "genre",
  TDRC: "year",
  TIT2: "title",
  TP1: "artist",
  TPE1: "artist",
  TRCK: "track",
  TRK: "track",
  TT2: "title",
  TYE: "year",
  TYER: "year",
};

const id3v1Genres = [
  "Blues",
  "Classic Rock",
  "Country",
  "Dance",
  "Disco",
  "Funk",
  "Grunge",
  "Hip-Hop",
  "Jazz",
  "Metal",
  "New Age",
  "Oldies",
  "Other",
  "Pop",
  "R&B",
  "Rap",
  "Reggae",
  "Rock",
  "Techno",
  "Industrial",
  "Alternative",
  "Ska",
  "Death Metal",
  "Pranks",
  "Soundtrack",
  "Euro-Techno",
  "Ambient",
  "Trip-Hop",
  "Vocal",
  "Jazz+Funk",
  "Fusion",
  "Trance",
  "Classical",
  "Instrumental",
  "Acid",
  "House",
  "Game",
  "Sound Clip",
  "Gospel",
  "Noise",
  "Alternative Rock",
  "Bass",
  "Soul",
  "Punk",
  "Space",
  "Meditative",
  "Instrumental Pop",
  "Instrumental Rock",
  "Ethnic",
  "Gothic",
  "Darkwave",
  "Techno-Industrial",
  "Electronic",
  "Pop-Folk",
  "Eurodance",
  "Dream",
  "Southern Rock",
  "Comedy",
  "Cult",
  "Gangsta",
  "Top 40",
  "Christian Rap",
  "Pop/Funk",
  "Jungle",
  "Native American",
  "Cabaret",
  "New Wave",
  "Psychedelic",
  "Rave",
  "Showtunes",
  "Trailer",
  "Lo-Fi",
  "Tribal",
  "Acid Punk",
  "Acid Jazz",
  "Polka",
  "Retro",
  "Musical",
  "Rock & Roll",
  "Hard Rock",
] as const;

function readSynchsafe(bytes: Uint8Array, offset: number) {
  return (
    (((bytes[offset] ?? 0) & 0x7f) << 21) |
    (((bytes[offset + 1] ?? 0) & 0x7f) << 14) |
    (((bytes[offset + 2] ?? 0) & 0x7f) << 7) |
    ((bytes[offset + 3] ?? 0) & 0x7f)
  );
}

function readUint(bytes: Uint8Array, offset: number, length: number) {
  let value = 0;
  for (let index = 0; index < length; index += 1)
    value = value * 256 + (bytes[offset + index] ?? 0);
  return value;
}

function readAscii(bytes: Uint8Array, start: number, end: number) {
  return String.fromCodePoint(...bytes.subarray(start, end));
}

/** Removes the 0x00 that unsynchronisation inserts after every 0xFF. */
function resynchronize(bytes: Uint8Array) {
  const output: number[] = [];
  for (let index = 0; index < bytes.length; index += 1) {
    const value = bytes[index] ?? 0;
    output.push(value);
    if (value === 0xff && bytes[index + 1] === 0) index += 1;
  }
  return Uint8Array.from(output);
}

function encodingLabel(encoding: number) {
  return encoding === 1
    ? "utf-16"
    : encoding === 2
      ? "utf-16be"
      : encoding === 3
        ? "utf-8"
        : "latin1";
}

function terminatorLength(encoding: number) {
  return encoding === 1 || encoding === 2 ? 2 : 1;
}

/** Finds the end of a null-terminated string in the given encoding. */
function findTerminator(bytes: Uint8Array, start: number, encoding: number) {
  const step = terminatorLength(encoding);
  for (let index = start; index + step <= bytes.length; index += step) {
    if (bytes[index] === 0 && (step === 1 || bytes[index + 1] === 0)) return index;
  }
  return bytes.length;
}

function decodeText(bytes: Uint8Array, encoding: number) {
  return new TextDecoder(encodingLabel(encoding)).decode(bytes).replaceAll("\0", " ").trim();
}

/** Replaces an ID3v1 genre number such as `(17)` with its name. */
function normalizeGenre(genre: string) {
  return genre.replace(
    /^\((\d+)\)$|^(\d+)$/,
    function genreName(match, inParentheses?: string, bare?: string) {
      return id3v1Genres[Number(inParentheses ?? bare)] ?? match;
    },
  );
}

function parseId3v2(bytes: Uint8Array): Id3Tags | null {
  if (readAscii(bytes, 0, 3) !== "ID3") return null;
  const major = bytes[3] ?? 0;
  if (major < 2 || major > 4) return null;
  const flags = bytes[5] ?? 0;
  const size = readSynchsafe(bytes, 6);
  let body = bytes.subarray(10, Math.min(bytes.length, 10 + size));
  if ((flags & 0x80) !== 0 && major < 4) body = resynchronize(body);
  let offset = 0;
  if ((flags & 0x40) !== 0 && major >= 3) {
    offset = major === 4 ? readSynchsafe(body, 0) : readUint(body, 0, 4) + 4;
  }
  const idLength = major === 2 ? 3 : 4;
  const headerLength = major === 2 ? 6 : 10;
  const tags: Id3Tags = { version: `ID3v2.${major}` };
  while (offset + headerLength <= body.length) {
    const id = readAscii(body, offset, offset + idLength);
    if (!/^[A-Z0-9]+$/.test(id)) break;
    const frameSize =
      major === 2
        ? readUint(body, offset + 3, 3)
        : major === 4
          ? readSynchsafe(body, offset + 4)
          : readUint(body, offset + 4, 4);
    const start = offset + headerLength;
    const frame = body.subarray(start, Math.min(body.length, start + frameSize));
    offset = start + frameSize;
    if (frame.length === 0) continue;
    const encoding = frame[0] ?? 0;
    const field = textFrames[id];
    if (field) {
      const text = decodeText(frame.subarray(1), encoding);
      if (text) tags[field] = field === "genre" ? normalizeGenre(text) : text;
    } else if (id === "COMM" || id === "COM") {
      const descriptionEnd = findTerminator(frame, 4, encoding);
      const text = decodeText(
        frame.subarray(descriptionEnd + terminatorLength(encoding)),
        encoding,
      );
      if (text && tags.comment === undefined) tags.comment = text;
    } else if ((id === "APIC" || id === "PIC") && tags.picture === undefined) {
      let cursor = 1;
      let mimeType: string;
      if (id === "PIC") {
        const format = readAscii(frame, 1, 4).toLowerCase();
        mimeType = format === "png" ? "image/png" : "image/jpeg";
        cursor = 4;
      } else {
        const mimeEnd = findTerminator(frame, 1, 0);
        mimeType = readAscii(frame, 1, mimeEnd) || "image/jpeg";
        cursor = mimeEnd + 1;
      }
      cursor += 1;
      const descriptionEnd = findTerminator(frame, cursor, encoding);
      const description = decodeText(frame.subarray(cursor, descriptionEnd), encoding);
      tags.picture = {
        data: frame.slice(descriptionEnd + terminatorLength(encoding)),
        description,
        mimeType: mimeType.includes("/") ? mimeType : `image/${mimeType.toLowerCase()}`,
      };
    }
  }
  return tags;
}

function parseId3v1(tail: Uint8Array): Id3Tags | null {
  if (tail.length < 128) return null;
  const tag = tail.subarray(tail.length - 128);
  if (readAscii(tag, 0, 3) !== "TAG") return null;
  function field(start: number, length: number) {
    return decodeText(
      tag.subarray(start, findTerminator(tag.subarray(0, start + length), start, 0)),
      0,
    );
  }
  const tags: Id3Tags = { version: "ID3v1" };
  const values: [TextField | "comment", string][] = [
    ["title", field(3, 30)],
    ["artist", field(33, 30)],
    ["album", field(63, 30)],
    ["year", field(93, 4)],
    ["comment", field(97, tag[125] === 0 && tag[126] !== 0 ? 28 : 30)],
  ];
  for (const [key, value] of values) if (value) tags[key] = value;
  if (tag[125] === 0 && (tag[126] ?? 0) !== 0) tags.track = String(tag[126]);
  const genre = id3v1Genres[tag[127] ?? 255];
  if (genre) tags.genre = genre;
  return tags;
}

/**
 * Reads ID3 tags from the start of an MP3 (ID3v2.2–2.4: text, comments, and cover art) or,
 * failing that, the 128-byte ID3v1 tag at its end.
 */
export function parseId3(head: Uint8Array, tail: Uint8Array = new Uint8Array(0)): Id3Tags | null {
  return parseId3v2(head) ?? parseId3v1(tail);
}

/** How many bytes from the start of a file to read to cover its whole ID3v2 tag. */
export function id3v2Length(header: Uint8Array) {
  if (readAscii(header, 0, 3) !== "ID3") return 0;
  return 10 + readSynchsafe(header, 6) + (((header[5] ?? 0) & 0x10) !== 0 ? 10 : 0);
}
