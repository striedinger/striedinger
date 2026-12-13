import hashlib
from pathlib import Path
import sys


def audit(path):
    data = path.read_bytes()
    if hashlib.sha256(data).hexdigest() != "ff8d8fefbf123574205085d6714c36149eb946d717a0c585c27f0f4ef58c4183":
        raise ValueError("Expected Unicode 17.0.0 CaseFolding.txt")
    mappings = {}
    for line in data.decode("utf8").splitlines():
        entry = line.partition("#")[0].strip()
        if not entry:
            continue
        source, status, target, _ = map(str.strip, entry.split(";"))
        if status in {"C", "S"}:
            mappings[int(source, 16)] = int(target, 16)
    for unit in range(128):
        expected = unit + 32 if 65 <= unit <= 90 else unit
        if mappings.get(unit, unit) != expected:
            raise ValueError(f"Unexpected ASCII fold for {unit}")
    extras = {key: target for key, target in mappings.items() if key >= 128 and target < 128}
    if extras != {0x017F: ord("s"), 0x212A: ord("k")}:
        raise ValueError(extras)
    print("Verified ASCII folds and non-ASCII preimages under Unicode 17.0.0", extras)


if __name__ == "__main__":
    audit(Path(sys.argv[1]))
