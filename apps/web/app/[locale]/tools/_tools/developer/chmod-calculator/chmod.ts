export const permissionClasses = ["owner", "group", "others"] as const;

export type PermissionClass = (typeof permissionClasses)[number];

export const permissionBits = ["read", "write", "execute"] as const;

export type PermissionBit = (typeof permissionBits)[number];

export const specialBits = ["setuid", "setgid", "sticky"] as const;

export type SpecialBit = (typeof specialBits)[number];

/** Unix file mode bits as a 12-bit number, such as `0o4755`. */
export type FileMode = number;

const bitValues: Readonly<Record<PermissionBit, number>> = { read: 4, write: 2, execute: 1 };

const classShifts: Readonly<Record<PermissionClass, number>> = { owner: 6, group: 3, others: 0 };

const specialValues: Readonly<Record<SpecialBit, number>> = {
  setuid: 0o4000,
  setgid: 0o2000,
  sticky: 0o1000,
};

export function getPermissionMask(permissionClass: PermissionClass, bit: PermissionBit) {
  return bitValues[bit] << classShifts[permissionClass];
}

export function getSpecialMask(bit: SpecialBit) {
  return specialValues[bit];
}

export function hasBit(mode: FileMode, mask: number) {
  return (mode & mask) !== 0;
}

export function toggleBit(mode: FileMode, mask: number) {
  return mode ^ mask;
}

/** Writes a mode as three octal digits, or four when a special bit is set. */
export function toOctal(mode: FileMode) {
  return mode > 0o777 ? mode.toString(8).padStart(4, "0") : mode.toString(8).padStart(3, "0");
}

/** Reads three or four octal digits, with an optional leading `0` or `0o`. */
export function parseOctal(text: string) {
  const digits = text.trim().replace(/^0o/i, "");
  if (!/^[0-7]{1,4}$/.test(digits)) return undefined;
  return Number.parseInt(digits, 8);
}

/** Writes the nine-character form `ls -l` shows, such as `rwsr-xr-t`. */
export function toSymbolic(mode: FileMode) {
  return permissionClasses
    .map(function describeClass(permissionClass) {
      const read = hasBit(mode, getPermissionMask(permissionClass, "read")) ? "r" : "-";
      const write = hasBit(mode, getPermissionMask(permissionClass, "write")) ? "w" : "-";
      const executes = hasBit(mode, getPermissionMask(permissionClass, "execute"));
      const special = getClassSpecialBit(permissionClass);
      const isSpecial = hasBit(mode, specialValues[special]);
      const specialLetter = special === "sticky" ? "t" : "s";
      const execute = isSpecial
        ? executes
          ? specialLetter
          : specialLetter.toUpperCase()
        : executes
          ? "x"
          : "-";
      return read + write + execute;
    })
    .join("");
}

function getClassSpecialBit(permissionClass: PermissionClass): SpecialBit {
  if (permissionClass === "owner") return "setuid";
  if (permissionClass === "group") return "setgid";
  return "sticky";
}

/** Reads `rwxr-xr-x`, optionally preceded by the file type character `ls -l` prints. */
export function parseSymbolic(text: string) {
  let symbols = text.trim();
  if (symbols.length === 10) symbols = symbols.slice(1);
  if (!/^[r-][w-][xsS-][r-][w-][xsS-][r-][w-][xtT-]$/.test(symbols)) return undefined;
  let mode = 0;
  for (const [classIndex, permissionClass] of permissionClasses.entries()) {
    const triplet = symbols.slice(classIndex * 3, classIndex * 3 + 3);
    if (triplet[0] === "r") mode |= getPermissionMask(permissionClass, "read");
    if (triplet[1] === "w") mode |= getPermissionMask(permissionClass, "write");
    const execute = triplet[2] ?? "-";
    if (/[xst]/.test(execute)) mode |= getPermissionMask(permissionClass, "execute");
    if (/[sStT]/.test(execute)) mode |= specialValues[getClassSpecialBit(permissionClass)];
  }
  return mode;
}

/** Writes a mode as `chmod` symbolic clauses, such as `u=rwx,g=rx,o=rx`. */
export function toSymbolicClauses(mode: FileMode) {
  const letters: Readonly<Record<PermissionClass, string>> = {
    owner: "u",
    group: "g",
    others: "o",
  };
  return permissionClasses
    .map(function describeClass(permissionClass) {
      let permissions = "";
      if (hasBit(mode, getPermissionMask(permissionClass, "read"))) permissions += "r";
      if (hasBit(mode, getPermissionMask(permissionClass, "write"))) permissions += "w";
      if (hasBit(mode, getPermissionMask(permissionClass, "execute"))) permissions += "x";
      const special = getClassSpecialBit(permissionClass);
      if (hasBit(mode, specialValues[special])) permissions += special === "sticky" ? "t" : "s";
      return `${letters[permissionClass]}=${permissions}`;
    })
    .join(",");
}

/** Quotes a path for a POSIX shell when it contains anything beyond safe characters. */
export function quoteShellPath(path: string) {
  if (/^[\w./-]+$/.test(path)) return path;
  return `'${path.replaceAll("'", String.raw`'\''`)}'`;
}

/** The default modes new files and directories get under a umask. */
export function applyUmask(umask: FileMode) {
  return { file: 0o666 & ~umask, directory: 0o777 & ~umask };
}

/** Whether anyone may write to the file, which is rarely intended. */
export function isWorldWritable(mode: FileMode) {
  return hasBit(mode, getPermissionMask("others", "write"));
}
