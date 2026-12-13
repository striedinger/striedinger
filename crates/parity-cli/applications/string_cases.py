import hashlib
import json
import subprocess


def check_string_calls(cli, folder, validator, emission):
    roots = [folder / "string" / side / "source" for side in ("original", "candidate")]
    data = []
    source = r"""export function evaluate({ text }, sub) {
    const marker = "😀";
    return [marker, text.match(/(a+)|(\d+)/g), text.split(/(a+)|(\d+)/),
        text.replace(/(\d+)/, "($1)"), text.replaceAll(/(a+)|(\d+)/g, sub), /\d/.test(text)];
}"""
    for side, path in enumerate(roots):
        path.mkdir(parents=True)
        code = source.replace("{ text }", "{ text, }").replace("/g,", "/gu,").replace("/g)", "/gu)")
        code = code.replace("/)", "/u)").replace("/,", "/u,").replace("/.", "/u.")
        (path / "entry.mts").write_text(code if side else source)
        config = path.parent / "config.json"
        config.write_text(json.dumps({"files": ["source/entry.mts"],
                                      "compilerOptions": emission["properties"]["compiler"]["const"]["options"]}))
        subprocess.run(["pnpm", "exec", "tsc", "--project", config], check=True, timeout=60)
        data.append((path.parent / "out/entry.mjs").read_bytes())

    def check(status, *flags):
        proc = subprocess.run([cli, "emission", "--runtime", *flags, *roots], capture_output=True, timeout=60)
        report = json.loads(proc.stdout)
        validator.validate(report)
        if proc.returncode != (0 if status == "PROVEN_EQUIVALENT" else 2) or report["status"] != status:
            raise RuntimeError(report)
        return report

    check("UNSUPPORTED", "--assume-regexp-intrinsics")
    flag = "--assume-string-intrinsics"
    report = check("PROVEN_EQUIVALENT", flag)
    row, = report["changes"]
    if check("PROVEN_EQUIVALENT", "--assume-global-undefined", flag)["changes"] != [row]:
        raise RuntimeError("Changed proof under unrelated policy")
    sites = row["regexp_sites"]
    if [site["method"] for site in sites] != ["match", "split", "replace", "replaceAll", "test"]:
        raise RuntimeError(sites)
    for side, code in enumerate(data):
        if hashlib.sha256(code).hexdigest() != row["emitted_sha256"][side]:
            raise RuntimeError("Unbound string inputs")
        for index in reversed(row["comma_bytes"][side]):
            if code[index] != 44:
                raise RuntimeError("Invalid binding punctuation")
            code = code[:index] + code[index+1:]
        for site in reversed(sites):
            start, end = site["literals"][side]
            if site["unicode_side"] != 1 or code[start] != 47 or (code[end-1] == 117) != bool(side):
                raise RuntimeError("Invalid string pattern span")
            if side:
                code = code[:end-1] + code[end:]
        if code != data[0] or hashlib.sha256(code).hexdigest() != row["canonical_sha256"]:
            raise RuntimeError("Incorrect string canonical form")
    weaker = dict(report, semantic_model="isolated-esm-regexp-v1")
    del weaker["assume_string_intrinsics"]
    plain = row.copy()
    del plain["comma_bytes"]
    for altered in (weaker, dict(weaker, changes=[plain]), dict(report, assume_string_intrinsics=False),
                    dict(report, assumptions=report["assumptions"][:-1]), dict(report, assume_regexp_intrinsics=False)):
        if validator.is_valid(altered):
            raise RuntimeError("Admitted an unscoped string comparison")
    driver = r"""
function run(fn, text, mode) {
  const calls = [];
  let count = 0;
  function sub(...args) {
    calls.push(args);
    if (mode === 1 && ++count === 2) throw 42;
    return { toString() { calls.push("coercion"); return "✓" } };
  }
  const replacement = mode === 2 ? {toString(){calls.push("template");return "[$&][$1][$2][$']"}} : sub;
  try { return JSON.stringify([fn({ text }, replacement),calls]); }
  catch(e){ if(e!==42) throw e; return JSON.stringify(["threw", calls]) }
}
const units = ["","a","aa","a1","2","\u017f","一","😀","\uD800","\uDFFF"];
for (const a of units) for (const b of units) for (const c of units) for (const mode of [0,1,2]) {
  const text = a+b+c;
  if (run(before,text,mode)!==run(after,text,mode)) throw Error("string trace");
}
for (const fn of [before,after]) {
  const [status,trace] = JSON.parse(run(fn,"a2a",1));
  if (status!=="threw" || trace.length!==3 || trace[1]!=="coercion" || trace[2][3]!==1) throw Error("abrupt trace");
}
const args = [];
after({text:"😀aa23"}, (...xs)=>{args.push(xs);return ""});
if(args[0][3]!==2 || args[1][3]!==4 || args[0][2]!==undefined) throw Error("capture or offset");
const custom = {match:r=>r.unicode,split(){},replace(){},replaceAll(){}};
if(before({text:custom})[1]===after({text:custom})[1]) throw Error("expected receiver dependency");
const flags = [];
Object.defineProperty(RegExp,Symbol.species,{value:class extends RegExp{
  constructor(r,f){super(r,f);flags.push(f)}
}});
before({text:"a"});after({text:"a"});
if(flags.length!==2 || flags[0]===flags[1]) throw Error("expected species dependency");
"""
    code = b"\n".join(source.replace(b"function evaluate(", b"function " + name + b"(")
                      for source, name in zip(data, (b"before", b"after"), strict=True))
    for engine in (["node", "--permission", "--input-type=module", "-"], ["bun", "-"]):
        subprocess.run(engine, input=code + driver.encode(), check=True, timeout=10)
    print("Checked 3000 string cases, UTF-16 offsets, replacement traces, receiver and species dependencies on Node and Bun")
