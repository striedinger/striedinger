const fileCategories = [
  "image",
  "video",
  "audio",
  "document",
  "archive",
  "code",
  "text",
  "data",
  "font",
  "executable",
  "database",
  "other",
] as const;

export type FileCategory = (typeof fileCategories)[number];

const extensionCategories: Readonly<Record<string, FileCategory>> = Object.fromEntries(
  (
    [
      [
        "image",
        "png jpg jpeg jfif gif webp avif heic heif bmp tif tiff ico cur svg psd jxl jp2 qoi dds exr hdr xcf icns raw cr2 cr3 nef arw dng orf rw2",
      ],
      ["video", "mp4 m4v mov mkv webm avi flv wmv mpg mpeg ts mts m2ts 3gp 3g2 ogv swf"],
      ["audio", "mp3 m4a aac flac ogg oga opus wav aif aiff mid midi amr ape wv au caf wma"],
      [
        "document",
        "pdf doc docx xls xlsx ppt pptx odt ods odp rtf epub mobi azw3 djvu ps eps pages key numbers chm",
      ],
      ["archive", "zip rar 7z gz tgz bz2 xz zst lz4 lz tar cab iso dmg deb rpm cpio z apk jar"],
      [
        "code",
        "js mjs cjs jsx ts tsx css scss less html htm vue svelte py rb go rs java kt swift c h cpp hpp cs php sh bash zsh ps1 lua dart r scala sql wasm",
      ],
      ["text", "txt md markdown log rst tex srt vtt ini cfg conf env"],
      ["data", "json xml yaml yml toml csv tsv parquet avro arrow ics vcf geojson gpx kml plist"],
      ["font", "ttf otf woff woff2 ttc eot"],
      ["executable", "exe dll msi elf so dylib bin app dex class"],
      ["database", "db sqlite sqlite3 mdb accdb kdbx"],
    ] as const
  ).flatMap(function expandCategory([category, extensions]) {
    return extensions.split(" ").map(function pairExtension(extension) {
      return [extension, category] as const;
    });
  }),
);

/** The extension of a file name in lowercase, without the dot, or an empty string. */
export function getExtension(fileName: string) {
  const baseName = fileName.slice(fileName.lastIndexOf("/") + 1);
  const dotIndex = baseName.lastIndexOf(".");
  return dotIndex > 0 ? baseName.slice(dotIndex + 1).toLowerCase() : "";
}

/** Groups a file by its extension into a broad kind, such as image or archive. */
export function categorizeExtension(extension: string): FileCategory {
  return extensionCategories[extension.toLowerCase()] ?? "other";
}
