"""Exercise repeated cache hits, resets and adversarial writes in Node and Bun."""

import json
from pathlib import Path
import subprocess
import sys
import tempfile


def check_nullable(cli):
    source = """
        const store = new Map(), weak = new WeakMap(), key = {}, exposed = new Map();
        export function cycle(flag){
            let a=store.get(key);
            const before=a;
            if(!a){a=new Intl.DateTimeFormat('en'); store.set(key,a)}
            let b=weak.get(key);
            const prior=b;
            if(!b){b=new Intl.ListFormat('en'); weak.set(key,b)}
            let n=flag?null:1;
            const start=n;
            n=-0;n=null;
            let d=exposed.get(key);
            const other=d;
            if(!d){d=1;exposed.set(key,d)}
            exposed.set(key,'bad');
            return [before===undefined||before===a, prior===undefined||prior===b,
                a instanceof Intl.DateTimeFormat, b instanceof Intl.ListFormat, start, n, other];
        }
    """
    program = '"use strict";' + source.replace("export ", "") + """
        console.log(JSON.stringify([cycle(true),cycle(false)]));
    """
    for runtime in ("node", "bun"):
        actual = json.loads(subprocess.check_output([runtime, "-e", program], timeout=30))
        if actual != [[True]*4+[None,None,None], [True]*4+[1,None,"bad"]]:
            raise RuntimeError((runtime, actual))
    with tempfile.TemporaryDirectory() as temp:
        subprocess.run(["git", "init", "-q", temp], check=True)
        (Path(temp) / "cycle.ts").write_text(source)
        proc = subprocess.run([cli, "verify", "--root", temp, "--application", "--standard-globals",
                               "--standard-collections"], capture_output=True, timeout=60)
        report = json.loads(proc.stdout)
        checks = report["project"]["modules"]["cycle.js"]["checks"]
        slots = [c for c in checks if c["kind"] == "binding_state"]
        if len(slots) != 4 or proc.returncode != 2 or slots[-1]["status"] != "UNSUPPORTED":
            raise RuntimeError(slots)
        for site, label, empty in zip(slots[:3], ["intl_date_time_format", "intl_list_format", "number"],
                                      ["undefined", "undefined", "null"], strict=True):
            state = site["state"]
            if (site["status"], state["invariant"], state["initial_empty"], state.get("initial_payload")) != (
                    "MODEL_CHECKED", label, empty, True):
                raise RuntimeError(site)


if __name__ == "__main__":
    check_nullable(Path(sys.argv[1]).resolve())
