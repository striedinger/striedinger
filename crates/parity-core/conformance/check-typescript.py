"""Reproduce erasure behavior using the monorepo's official TypeScript compiler."""
import json
import pathlib
import subprocess
import tempfile

repository = pathlib.Path(__file__).resolve().parents[3]
version = subprocess.check_output(["pnpm", "exec", "tsc", "--version"], cwd=repository, text=True).strip()
with tempfile.TemporaryDirectory() as directory:
    root = pathlib.Path(directory)
    source = root / "erasure.ts"
    source.write_text("function identity(value: number): number { return value; }\nconst result = identity(false as unknown as number);\nif (!Object.is(result, false)) throw new Error('annotation changed runtime behavior');\nenum Token { First }\nif (Token.First !== 0) throw new Error('enum emission failed');\nconsole.log('ok');\n")
    typed = root / "selector.ts"
    typed.write_text("const selector = (x?: number) => x ?? 100;\n")
    (root / "tsconfig.json").write_text(json.dumps({"compilerOptions": {"target": "ESNext", "module": "ESNext", "types": [], "strict": True, "outDir": "out"}, "files": [str(source), str(typed)]}))
    subprocess.run(["pnpm", "exec", "tsc", "--project", str(root / "tsconfig.json")], cwd=repository, check=True, capture_output=True, text=True, timeout=30)
    emitted = root / "out" / "erasure.js"
    output = emitted.read_text()
    if "as unknown" in output or "value: number" in output:
        raise RuntimeError("types/assertions were not erased")
    cli = repository / "target/debug/parity"
    js = root / "out" / "selector.js"
    result = json.loads(subprocess.check_output([cli, "compare", typed, js, "--domain", "number-undefined"], text=True, timeout=15))
    if result["source_languages"] != ["typescript", "javascript"] or not result["structural_identity"] or result["status"] != "SOLVER_VERIFIED":
        raise RuntimeError("compiler-emitted selector and typed module disagree")
    fixture = root / "selector.mjs"
    fixture.write_text(js.read_text() + "\nif (!Object.is(selector(-0), -0) || selector(undefined) !== 100) throw Error('selector');\n")
    engines = {}
    for tool in ["node", "bun"]:
        subprocess.run([tool, fixture], check=True, timeout=5)
        result = subprocess.check_output([tool, str(emitted)], text=True, timeout=5).strip()
        if result != "ok":
            raise RuntimeError(f"{tool} disagreed with TypeScript erasure")
        engines[tool] = subprocess.check_output([tool, "--version"], text=True).strip()
    print(json.dumps({"compiler": version, "engines": engines, "annotation_assertion_erasure": "passed", "enum_runtime_emission": "passed", "typed_selector_vs_emitted_js": "passed", "scope": "two official-compiler fixtures; enums and assertions remain unsupported by Parity"}, indent=2))
