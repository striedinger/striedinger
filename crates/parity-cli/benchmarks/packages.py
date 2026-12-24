import argparse
import base64
import hashlib
import json
from pathlib import Path
import re
import shutil
import tarfile


def extract(name, version, archives, destination, lock):
    key = f"{name}@{version}"
    archive = archives / (name.replace("/", "_") + ".tgz")
    with archive.open("rb") as stream:
        digest = base64.b64encode(hashlib.file_digest(stream, "sha512").digest()).decode()
        pattern = r"(?m)^  '?" + re.escape(key) + r"'?:\n    resolution: \{integrity: sha512-" + re.escape(digest) + r"\}"
        if not re.search(pattern, lock):
            raise ValueError(f"Archive does not match pnpm-lock.yaml for {key}")
        stream.seek(0)
        size = 0
        with tarfile.open(fileobj=stream, mode="r:gz") as tar:
            for item in tar:
                if not item.isfile() or not item.name.startswith("package/"):
                    continue
                path = item.name.removeprefix("package/")
                if not path.endswith((".js", ".mjs", ".cjs", ".json")):
                    continue
                size += item.size
                if size > 400_000_000 or any(p in ("", ".", "..") for p in path.split("/")):
                    raise ValueError(f"Invalid archive member in {key}")
                target = destination / name / path
                if not target.resolve().is_relative_to(destination):
                    raise ValueError(f"Path escapes snapshot in {key}")
                target.parent.mkdir(parents=True, exist_ok=True)
                with target.open("xb") as output:
                    shutil.copyfileobj(tar.extractfile(item), output)
    info = json.loads((destination / name / "package.json").read_text())
    if info["name"] != name or info["version"] != version:
        raise ValueError(key)


def main():
    parser = argparse.ArgumentParser(description="Materialize the v16 web benchmark from verified npm archives")
    parser.add_argument("archives", type=Path, nargs="?")
    parser.add_argument("destination", type=Path, nargs="?")
    args = parser.parse_args()
    pins = json.loads(Path(__file__).with_suffix(".json").read_text())
    if not args.archives and not args.destination:
        for name, version in pins.items():
            filename = name.replace("/", "_") + ".tgz"
            print(filename, f"https://registry.npmjs.org/{name}/-/{name.split('/')[-1]}-{version}.tgz")
        return
    if not args.destination:
        parser.error("supply an archive directory and a new output directory")
    dest = args.destination.resolve()
    dest.mkdir()
    lock = Path("pnpm-lock.yaml").read_text()
    for name, version in pins.items():
        extract(name, version, args.archives, dest, lock)
    shutil.copyfile("package.json", dest / "package.json")


if __name__ == "__main__":
    main()
