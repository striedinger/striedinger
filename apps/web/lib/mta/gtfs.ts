export type GtfsRow = Readonly<Record<string, string>>;

function parseLine(line: string): string[] {
  const cells: string[] = [];
  let cell = "";
  let isQuoted = false;
  for (const character of line.trim()) {
    if (character === '"') isQuoted = !isQuoted;
    else if (character === "," && !isQuoted) {
      cells.push(cell.trim());
      cell = "";
    } else cell += character;
  }
  return [...cells, cell.trim()];
}

export function parseGtfsTable(text: string): GtfsRow[] {
  const [header = "", ...lines] = text.trim().split("\n");
  const names = parseLine(header);
  return lines.map(function toRow(line) {
    const cells = parseLine(line);
    return Object.fromEntries(
      names.map(function toEntry(name, index) {
        return [name, cells[index] ?? ""] as const;
      }),
    );
  });
}

export function parseGtfsClock(clock: string): number {
  const [hours = 0, minutes = 0, seconds = 0] = clock.split(":").map(Number);
  return hours * 3_600 + minutes * 60 + seconds;
}
