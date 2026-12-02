import type { FileCategory } from "../shared/file-categories";

interface Signature {
  bytes: readonly (number | null)[];
  offset: number;
}

/** A file format recognized by the bytes it starts with (its magic number). */
export interface FileFormat {
  category: FileCategory;
  extensions: readonly string[];
  id: string;
  mime: string;
  name: string;
  signatures: readonly Signature[];
}

function hex(pattern: string, offset = 0): Signature {
  return {
    offset,
    bytes: pattern.split(" ").map(function parseByte(token) {
      return token === "??" ? null : Number.parseInt(token, 16);
    }),
  };
}

function ascii(text: string, offset = 0): Signature {
  return {
    offset,
    bytes: Array.from(text, function toByte(character) {
      return character.codePointAt(0) ?? 0;
    }),
  };
}

function ftyp(...brands: string[]): Signature[] {
  return brands.map(function brandSignature(brand) {
    return ascii(`ftyp${brand.padEnd(4, " ")}`, 4);
  });
}

function format(
  id: string,
  name: string,
  mime: string,
  category: FileCategory,
  extensions: string,
  signatures: readonly Signature[],
): FileFormat {
  return { id, name, mime, category, extensions: extensions.split(" "), signatures };
}

/**
 * Formats in match order: longer and more specific signatures come before shorter ones that
 * share a prefix, such as WebP before generic RIFF.
 */
export const fileFormats: readonly FileFormat[] = [
  format("png", "PNG", "image/png", "image", "png", [hex("89 50 4E 47 0D 0A 1A 0A")]),
  format("jpeg", "JPEG", "image/jpeg", "image", "jpg jpeg jfif jpe", [hex("FF D8 FF")]),
  format("gif", "GIF", "image/gif", "image", "gif", [ascii("GIF87a"), ascii("GIF89a")]),
  format("webp", "WebP", "image/webp", "image", "webp", [
    hex("52 49 46 46 ?? ?? ?? ?? 57 45 42 50"),
  ]),
  format("avif", "AVIF", "image/avif", "image", "avif", ftyp("avif", "avis")),
  format(
    "heic",
    "HEIC",
    "image/heic",
    "image",
    "heic heif",
    ftyp("heic", "heix", "hevc", "heim", "heis", "mif1", "msf1"),
  ),
  format("jxl", "JPEG XL", "image/jxl", "image", "jxl", [
    hex("FF 0A"),
    hex("00 00 00 0C 4A 58 4C 20 0D 0A 87 0A"),
  ]),
  format("jp2", "JPEG 2000", "image/jp2", "image", "jp2 j2k jpf", [
    hex("00 00 00 0C 6A 50 20 20 0D 0A 87 0A"),
    hex("FF 4F FF 51"),
  ]),
  format("tiff", "TIFF", "image/tiff", "image", "tif tiff dng nef arw cr2", [
    hex("49 49 2A 00"),
    hex("4D 4D 00 2A"),
    hex("49 49 2B 00"),
    hex("4D 4D 00 2B"),
  ]),
  format("cr3", "Canon CR3", "image/x-canon-cr3", "image", "cr3", ftyp("crx")),
  format("orf", "Olympus ORF", "image/x-olympus-orf", "image", "orf", [
    hex("49 49 52 4F"),
    hex("49 49 52 53"),
  ]),
  format("rw2", "Panasonic RW2", "image/x-panasonic-rw2", "image", "rw2", [hex("49 49 55 00")]),
  format("bmp", "BMP", "image/bmp", "image", "bmp dib", [hex("42 4D ?? ?? ?? ?? 00 00 00 00")]),
  format("ico", "ICO", "image/x-icon", "image", "ico", [hex("00 00 01 00 ?? 00")]),
  format("cur", "Windows cursor", "image/x-win-bitmap", "image", "cur", [hex("00 00 02 00 ?? 00")]),
  format("icns", "Apple Icon Image", "image/icns", "image", "icns", [ascii("icns")]),
  format("psd", "Photoshop", "image/vnd.adobe.photoshop", "image", "psd psb", [ascii("8BPS")]),
  format("xcf", "GIMP XCF", "image/x-xcf", "image", "xcf", [ascii("gimp xcf")]),
  format("qoi", "QOI", "image/qoi", "image", "qoi", [ascii("qoif")]),
  format("dds", "DirectDraw Surface", "image/vnd-ms.dds", "image", "dds", [ascii("DDS ")]),
  format("exr", "OpenEXR", "image/x-exr", "image", "exr", [hex("76 2F 31 01")]),
  format("hdr", "Radiance HDR", "image/vnd.radiance", "image", "hdr", [
    ascii("#?RADIANCE"),
    ascii("#?RGBE"),
  ]),
  format("flif", "FLIF", "image/flif", "image", "flif", [ascii("FLIF")]),

  format("wav", "WAV", "audio/wav", "audio", "wav", [hex("52 49 46 46 ?? ?? ?? ?? 57 41 56 45")]),
  format("avi", "AVI", "video/x-msvideo", "video", "avi", [
    hex("52 49 46 46 ?? ?? ?? ?? 41 56 49 20"),
  ]),
  format("aiff", "AIFF", "audio/aiff", "audio", "aif aiff aifc", [
    hex("46 4F 52 4D ?? ?? ?? ?? 41 49 46 46"),
    hex("46 4F 52 4D ?? ?? ?? ?? 41 49 46 43"),
  ]),
  format("flac", "FLAC", "audio/flac", "audio", "flac", [ascii("fLaC")]),
  format("mp3", "MP3", "audio/mpeg", "audio", "mp3", [
    ascii("ID3"),
    hex("FF FB"),
    hex("FF F3"),
    hex("FF F2"),
  ]),
  format("aac", "AAC (ADTS)", "audio/aac", "audio", "aac", [hex("FF F1"), hex("FF F9")]),
  format(
    "m4a",
    "MPEG-4 audio",
    "audio/mp4",
    "audio",
    "m4a m4b m4p",
    ftyp("M4A", "M4B", "M4P", "F4A"),
  ),
  format("ogg", "Ogg", "audio/ogg", "audio", "ogg oga ogv opus", [ascii("OggS")]),
  format("midi", "MIDI", "audio/midi", "audio", "mid midi", [ascii("MThd")]),
  format("amr", "AMR", "audio/amr", "audio", "amr", [ascii("#!AMR")]),
  format("ape", "Monkey's Audio", "audio/ape", "audio", "ape", [ascii("MAC ")]),
  format("wavpack", "WavPack", "audio/wavpack", "audio", "wv", [ascii("wvpk")]),
  format("au", "Sun audio", "audio/basic", "audio", "au snd", [ascii(".snd")]),
  format("caf", "Core Audio", "audio/x-caf", "audio", "caf", [ascii("caff")]),

  format("mov", "QuickTime", "video/quicktime", "video", "mov qt", [
    ...ftyp("qt"),
    ascii("moov", 4),
    ascii("mdat", 4),
    ascii("wide", 4),
  ]),
  format(
    "3gp",
    "3GPP",
    "video/3gpp",
    "video",
    "3gp 3g2",
    ftyp("3gp4", "3gp5", "3gp6", "3gp7", "3g2a", "3g2b", "3gg6"),
  ),
  format("m4v", "MPEG-4 video", "video/x-m4v", "video", "m4v", ftyp("M4V", "M4VH", "M4VP")),
  format("mp4", "MPEG-4", "video/mp4", "video", "mp4 m4v", [
    ...ftyp(
      "isom",
      "iso2",
      "iso4",
      "iso5",
      "iso6",
      "mp41",
      "mp42",
      "avc1",
      "dash",
      "msnv",
      "f4v",
      "mmp4",
      "XAVC",
      "MSNV",
      "NDAS",
      "kddi",
    ),
    ascii("ftyp", 4),
  ]),
  format("mkv", "Matroska", "video/x-matroska", "video", "mkv mka mks webm", [hex("1A 45 DF A3")]),
  format("flv", "Flash video", "video/x-flv", "video", "flv", [hex("46 4C 56 01")]),
  format("mpeg", "MPEG program stream", "video/mpeg", "video", "mpg mpeg vob", [
    hex("00 00 01 BA"),
    hex("00 00 01 B3"),
  ]),
  format("asf", "Windows Media", "video/x-ms-asf", "video", "wmv wma asf", [
    hex("30 26 B2 75 8E 66 CF 11 A6 D9 00 AA 00 62 CE 6C"),
  ]),
  format("swf", "Flash", "application/x-shockwave-flash", "video", "swf", [
    ascii("FWS"),
    ascii("CWS"),
    ascii("ZWS"),
  ]),

  format("zip", "ZIP", "application/zip", "archive", "zip", [
    hex("50 4B 03 04"),
    hex("50 4B 05 06"),
    hex("50 4B 07 08"),
  ]),
  format("rar", "RAR", "application/vnd.rar", "archive", "rar", [
    hex("52 61 72 21 1A 07 01 00"),
    hex("52 61 72 21 1A 07 00"),
  ]),
  format("7z", "7-Zip", "application/x-7z-compressed", "archive", "7z", [hex("37 7A BC AF 27 1C")]),
  format("gzip", "Gzip", "application/gzip", "archive", "gz tgz", [hex("1F 8B 08")]),
  format("bzip2", "Bzip2", "application/x-bzip2", "archive", "bz2 tbz2", [ascii("BZh")]),
  format("xz", "XZ", "application/x-xz", "archive", "xz txz", [hex("FD 37 7A 58 5A 00")]),
  format("zstd", "Zstandard", "application/zstd", "archive", "zst", [hex("28 B5 2F FD")]),
  format("lz4", "LZ4", "application/x-lz4", "archive", "lz4", [hex("04 22 4D 18")]),
  format("lzip", "Lzip", "application/x-lzip", "archive", "lz", [ascii("LZIP")]),
  format("compress", "Unix compress", "application/x-compress", "archive", "z", [
    hex("1F 9D"),
    hex("1F A0"),
  ]),
  format("cab", "Cabinet", "application/vnd.ms-cab-compressed", "archive", "cab", [ascii("MSCF")]),
  format("deb", "Debian package", "application/vnd.debian.binary-package", "archive", "deb", [
    ascii("!<arch>\ndebian"),
  ]),
  format("ar", "Unix archive", "application/x-archive", "archive", "a ar lib", [
    ascii("!<arch>\n"),
  ]),
  format("rpm", "RPM package", "application/x-rpm", "archive", "rpm", [hex("ED AB EE DB")]),
  format("cpio", "cpio", "application/x-cpio", "archive", "cpio", [
    ascii("070701"),
    ascii("070707"),
    hex("C7 71"),
  ]),
  format("tar", "TAR", "application/x-tar", "archive", "tar", [ascii("ustar", 257)]),
  format("iso", "ISO 9660 disk image", "application/x-iso9660-image", "archive", "iso", [
    ascii("CD001", 32_769),
    ascii("CD001", 34_817),
    ascii("CD001", 36_865),
  ]),
  format("xar", "XAR", "application/x-xar", "archive", "xar pkg", [ascii("xar!")]),

  format("pdf", "PDF", "application/pdf", "document", "pdf", [ascii("%PDF-")]),
  format(
    "ole",
    "Microsoft Office 97–2003 (OLE)",
    "application/x-ole-storage",
    "document",
    "doc xls ppt msg msi vsd",
    [hex("D0 CF 11 E0 A1 B1 1A E1")],
  ),
  format("rtf", "Rich Text", "application/rtf", "document", "rtf", [ascii("{\\rtf")]),
  format("ps", "PostScript", "application/postscript", "document", "ps eps", [
    ascii("%!PS"),
    hex("C5 D0 D3 C6"),
  ]),
  format("djvu", "DjVu", "image/vnd.djvu", "document", "djvu djv", [ascii("AT&TFORM")]),
  format("mobi", "Mobipocket", "application/x-mobipocket-ebook", "document", "mobi azw azw3 prc", [
    ascii("BOOKMOBI", 60),
  ]),
  format("chm", "Compiled HTML Help", "application/vnd.ms-htmlhelp", "document", "chm", [
    ascii("ITSF"),
  ]),
  format("indd", "InDesign", "application/x-indesign", "document", "indd", [
    hex("06 06 ED F5 D8 1D 46 E5 BD 31 EF E7 FE 74 B7 1D"),
  ]),

  format("woff", "WOFF", "font/woff", "font", "woff", [ascii("wOFF")]),
  format("woff2", "WOFF2", "font/woff2", "font", "woff2", [ascii("wOF2")]),
  format("otf", "OpenType", "font/otf", "font", "otf", [ascii("OTTO")]),
  format("ttf", "TrueType", "font/ttf", "font", "ttf", [hex("00 01 00 00 00"), ascii("true")]),
  format("ttc", "TrueType collection", "font/collection", "font", "ttc", [ascii("ttcf")]),
  format("eot", "Embedded OpenType", "application/vnd.ms-fontobject", "font", "eot", [
    hex("4C 50", 34),
  ]),

  format(
    "pe",
    "Windows executable (PE)",
    "application/vnd.microsoft.portable-executable",
    "executable",
    "exe dll sys scr ocx efi",
    [ascii("MZ")],
  ),
  format("elf", "ELF", "application/x-elf", "executable", "elf so o bin", [hex("7F 45 4C 46")]),
  format("macho", "Mach-O", "application/x-mach-binary", "executable", "dylib bundle", [
    hex("FE ED FA CE"),
    hex("FE ED FA CF"),
    hex("CE FA ED FE"),
    hex("CF FA ED FE"),
  ]),
  format("fat", "Mach-O universal binary", "application/x-mach-binary", "executable", "dylib", [
    hex("CA FE BA BE"),
  ]),
  format("wasm", "WebAssembly", "application/wasm", "executable", "wasm", [hex("00 61 73 6D")]),
  format("dex", "Android DEX", "application/vnd.android.dex", "executable", "dex", [
    ascii("dex\n"),
  ]),
  format("lnk", "Windows shortcut", "application/x-ms-shortcut", "executable", "lnk", [
    hex("4C 00 00 00 01 14 02 00"),
  ]),
  format("lua", "Lua bytecode", "application/x-lua-bytecode", "executable", "luac", [
    hex("1B 4C 75 61"),
  ]),
  format("script", "Script", "text/x-shellscript", "code", "sh bash zsh py pl rb", [ascii("#!")]),

  format("sqlite", "SQLite", "application/vnd.sqlite3", "database", "sqlite sqlite3 db", [
    ascii("SQLite format 3\u0000"),
  ]),
  format("access", "Microsoft Access", "application/x-msaccess", "database", "mdb accdb", [
    ascii("\u0000\u0001\u0000\u0000Standard Jet DB"),
    ascii("\u0000\u0001\u0000\u0000Standard ACE DB"),
  ]),
  format("kdbx", "KeePass", "application/x-keepass2", "database", "kdbx", [
    hex("03 D9 A2 9A 67 FB 4B B5"),
  ]),

  format("parquet", "Apache Parquet", "application/vnd.apache.parquet", "data", "parquet", [
    ascii("PAR1"),
  ]),
  format("arrow", "Apache Arrow", "application/vnd.apache.arrow.file", "data", "arrow feather", [
    ascii("ARROW1"),
  ]),
  format("avro", "Apache Avro", "application/avro", "data", "avro", [hex("4F 62 6A 01")]),
  format("orc", "Apache ORC", "application/x-orc", "data", "orc", [ascii("ORC")]),
  format("hdf5", "HDF5", "application/x-hdf5", "data", "h5 hdf5", [hex("89 48 44 46 0D 0A 1A 0A")]),
  format("netcdf", "NetCDF", "application/x-netcdf", "data", "nc", [
    ascii("CDF\u0001"),
    ascii("CDF\u0002"),
  ]),
  format("pcap", "Packet capture", "application/vnd.tcpdump.pcap", "data", "pcap cap", [
    hex("D4 C3 B2 A1"),
    hex("A1 B2 C3 D4"),
  ]),
  format("pcapng", "Packet capture (pcapng)", "application/x-pcapng", "data", "pcapng", [
    hex("0A 0D 0D 0A"),
  ]),
  format("bplist", "Binary property list", "application/x-bplist", "data", "plist", [
    ascii("bplist00"),
  ]),
  format("glb", "glTF binary", "model/gltf-binary", "data", "glb", [ascii("glTF")]),
  format("fbx", "FBX", "application/octet-stream", "data", "fbx", [ascii("Kaydara FBX Binary")]),
  format("blend", "Blender", "application/x-blender", "data", "blend", [ascii("BLENDER")]),
  format("torrent", "BitTorrent", "application/x-bittorrent", "data", "torrent", [
    ascii("d8:announce"),
    ascii("d13:announce-list"),
  ]),
  format("gitpack", "Git pack", "application/x-git", "data", "pack", [ascii("PACK")]),
  format("luks", "LUKS encrypted volume", "application/x-luks", "data", "img luks", [
    hex("4C 55 4B 53 BA BE"),
  ]),
  format("pgp", "PGP armored data", "application/pgp-encrypted", "data", "asc pgp gpg", [
    ascii("-----BEGIN PGP"),
  ]),
  format("pem", "PEM", "application/x-pem-file", "data", "pem crt cer key csr", [
    ascii("-----BEGIN "),
  ]),
  format("ics", "iCalendar", "text/calendar", "data", "ics ical", [ascii("BEGIN:VCALENDAR")]),
  format("vcard", "vCard", "text/vcard", "data", "vcf vcard", [ascii("BEGIN:VCARD")]),
];
