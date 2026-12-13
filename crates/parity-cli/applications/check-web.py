"""Compare the tracked web sources with an isolated TypeScript ESNext emission."""
from pathlib import Path
import json
import shutil
import subprocess
import sys
import tempfile


repo = Path(__file__).resolve().parents[3]
web = repo / "apps/web"


def emit(directory):
    source = directory / "source"
    source.mkdir()
    names = subprocess.check_output(["git", "ls-files", "-z", "--", "."], cwd=web)
    files = []
    for name in names.split(b"\0"):
        if not name:
            continue
        relative = Path(name.decode())
        original = web / relative
        if not original.is_file() or original.resolve() != original:
            raise ValueError(f"Expected regular tracked file at {original}")
        target = source / relative
        target.parent.mkdir(exist_ok=True, parents=True)
        shutil.copyfile(original, target)
        if relative.suffix in {".ts", ".tsx", ".js", ".jsx", ".mjs", ".mts"} and not name.endswith((b".d.ts", b".d.mts")):
            files.append(str(target))
    project = directory / "tsconfig.json"
    options = {"target": "ESNext", "module": "ESNext", "jsx": "react-jsx", "allowJs": True,
               "noCheck": True, "noResolve": True, "types": [], "rootDir": "source", "outDir": "output"}
    project.write_text(json.dumps({"files": files, "compilerOptions": options}))
    subprocess.run(["pnpm", "exec", "tsc", "--project", project], cwd=repo,
                   stdout=sys.stderr, check=True, timeout=300)


def main():
    with tempfile.TemporaryDirectory() as tmp:
        directory = Path(tmp)
        emit(directory)
        cli = repo / "target/release/parity"
        return subprocess.run([cli, "app", directory / "source", directory / "output",
                               "--assume-immutable-records", "--assume-numeric-intrinsics"],
                              cwd=repo, timeout=360).returncode


if __name__ == "__main__":
    sys.exit(main())
