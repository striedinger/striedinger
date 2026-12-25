"""Compare the emitted application checks with runtime kinds for fixed record fixtures."""

import json
from pathlib import Path
import subprocess
import sys
import tempfile


CASES = [
    ("const source={n:flag?-0:NaN}; const copy=source; read(copy);", True),
    ("const relay=p=>read(p); relay({n:Infinity});", True),
    ("const make=n=>({n}); read(make(3));", True),
    ("const make=n=>({n}); const {n:x}=make(4); out=x;", True),
    ("const make=n=>flag?{n}:{n:0}; out=make(5).n;", True),
    ("const make=()=>({size:2}); out=make().size;", True),
    ("const p={n:1}; const other=p; other.n='bad'; read(p);", False),
    ("const p={n:1}; Object.assign(p,{n:false}); read(p);", False),
    ("const p={n:1}; delete p.n; read(p);", False),
    ("const p={n:1}; Object.defineProperty(p,'n',{value:null}); read(p);", False),
    ("const p={n:1}; const mutate=()=>{p.n='bad'}; mutate(); read(p);", False),
    ("const p={get n(){return flag?1:'bad'}}; read(p);", False),
    ("const p={__proto__:{n:'bad'}}; read(p);", False),
    ("const p={n:1,...{n:'bad'}}; read(p);", False),
    ("const make=n=>flag?{n}:{n:'bad'}; out=make(1).n;", False),
    ("const make=n=>({n}); const x=make(1); const y=x; y.n='bad'; out=x.n;", False),
    ("const make=async()=>({n:1}); out=make().n;", False),
    ("const make=n=>({n}); read(make(1)); read(make('bad'));", False),
    ("const make=()=>({n:'bad'}); out=make().n;", False),
]


def check_projections(cli):
    reader = "function read({n}){out=n}"
    source = "".join(
        f"export function probe{i}(flag){{let out=0;{reader if 'read(' in body else ''}{body}return out}}\n"
        for i, (body, _) in enumerate(CASES)
    )
    calls = ",".join(f"[typeof probe{i}(true),typeof probe{i}(false)]" for i in range(len(CASES)))
    script = '"use strict";' + source.replace("export ", "") + f"console.log(JSON.stringify([{calls}]))"
    results = [
        json.loads(subprocess.check_output([runtime, "-e", script], timeout=30))
        for runtime in ("node", "bun")
    ]
    if results[0] != results[1]:
        raise RuntimeError("Node and Bun disagree on the record fixtures")
    with tempfile.TemporaryDirectory() as directory:
        subprocess.run(["git", "init", "-q", directory], check=True)
        (Path(directory) / "records.ts").write_text(source)
        proc = subprocess.run(
            [cli, "verify", "--root", directory, "--application"],
            capture_output=True, timeout=60,
        )
        report = json.loads(proc.stdout)
        checks = report["project"]["modules"]["records.js"]["checks"]
        states = [c for c in checks if c["kind"] == "binding_state"]
        for (body, expected), state, kinds in zip(CASES, states, results[0], strict=True):
            if (state["status"] == "MODEL_CHECKED") != expected or expected != (set(kinds) == {"number"}):
                raise RuntimeError((body, state, kinds))
        if proc.returncode != 1 or states[-1]["status"] != "VIOLATED":
            raise RuntimeError("Missed the string write through a returned record")


if __name__ == "__main__":
    check_projections(Path(sys.argv[1]).resolve())
