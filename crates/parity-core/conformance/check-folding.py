import hashlib
from pathlib import Path
import sys


PINS = {
    "CaseFolding.txt": "ff8d8fefbf123574205085d6714c36149eb946d717a0c585c27f0f4ef58c4183",
    "UnicodeData.txt": "2e1efc1dcb59c575eedf5ccae60f95229f706ee6d031835247d843c11d96470c",
    "SpecialCasing.txt": "efc25faf19de21b92c1194c111c932e03d2a5eaf18194e33f1156e96de4c9588",
}


def rows(path, name):
    data = path.read_bytes()
    if hashlib.sha256(data).hexdigest() != PINS[name]:
        raise ValueError("Expected Unicode 17.0.0 " + name)
    for line in data.decode("utf8").splitlines():
        entry = line.partition("#")[0].strip()
        if entry:
            yield [s.strip() for s in entry.split(";")]


def audit(path):
    mappings = {int(source, 16): int(target, 16)
                for source, status, target, _ in rows(path, "CaseFolding.txt") if status in {"C", "S"}}
    for unit in range(128):
        expected = unit + 32 if 65 <= unit <= 90 else unit
        if mappings.get(unit, unit) != expected:
            raise ValueError(f"Unexpected ASCII fold for {unit}")
    extras = {key: target for key, target in mappings.items() if key >= 128 and target < 128}
    if extras != {0x017F: ord("s"), 0x212A: ord("k")}:
        raise ValueError(extras)
    print("Verified ASCII folds and non-ASCII preimages under Unicode 17.0.0", extras)
    spaces = {*range(9, 14), 32, 0xa0, 0x1680, *range(0x2000, 0x200b),
              0x2028, 0x2029, 0x202f, 0x205f, 0x3000, 0xfeff}
    inert = spaces | {*range(0xa0, 0xb5), *range(0xb6, 0xc0), 0xd7, 0xf7, *range(0x2000, 0x2070)}
    edges = set(mappings.items())
    for name, field in (("UnicodeData.txt", 12), ("SpecialCasing.txt", 3)):
        for row in rows(path.with_name(name), name):
            source = int(row[0], 16)
            targets = row[field].split()
            if len(targets) == 1:
                edges.add((source, int(targets[0], 16)))
            elif source in inert and name == "SpecialCasing.txt":
                raise ValueError(("Special casing of accepted unit", row))
    for source, target in edges:
        if source != target and (source in inert or target in inert):
            raise ValueError(("Non-singleton case mapping", source, target))
    print(f"Verified {len(inert)} singleton units including all {len(spaces)} ECMAScript spaces and line terminators")


if __name__ == "__main__":
    audit(Path(sys.argv[1]))
