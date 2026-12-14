import hashlib
import json
from pathlib import Path
import subprocess


HELPER = """export async function consumeResult(pending, consume, onRejected?) {
    let value;
    try {
        value = await pending;
    }
    catch (error) {
        if (!onRejected) throw error;
        onRejected(error);
        return;
    }
    await consume(value);
}"""


def module(candidate):
    def register(pending, callback, body):
        handler = f"function {callback} {{\n{body}"
        if candidate:
            return "consumeResult(" + pending.replace("\n", "") + ", " + handler + "\n})"
        separator = "\n" if "\n" in pending else ""
        return pending + separator + ".then(" + handler + "\nreturn undefined;\n})"

    send = register("encryptMessage(peer.key, message)", "sendEncryptedMessage(payload)",
                    'if (peer.channel.readyState === "open") peer.channel.send(payload);')
    audio = register("addClipSamples(audioSource, stretched, AudioSample)", "closeAudio()", "audioSource.close();")
    track = register("subtitles\n.add(captionsToWebVtt(request.captions, request.trim))", "closeTrack()", "subtitles.close();")
    header = 'import {consumeResult} from "./helper.mjs";' if candidate else ''
    return header + """
export function create(deps: any) {
    const {peers, encryptMessage, conversion, output, audioSource, stretched, AudioSample,
        addClipSamples, subtitles, captionsToWebVtt, request} = deps;
    async function broadcastMessage(message, excludedPeerId?) {
        const sends = [];
        for (const peer of peers.current.values()) {
            if (peer.id === excludedPeerId || peer.channel.readyState !== "open") continue;
            sends.push(SEND);
        }
        await Promise.all(sends);
    }
    async function sendMessage(message) {
        await broadcastMessage(message);
        return true;
    }
    async function convert() {
        await Promise.all([
            conversion.execute(),
            stretched && audioSource
                ? AUDIO
                : Promise.resolve(),
        ]);
        await output.finalize();
    }
    async function exportVideo() {
        await Promise.all([
            conversion.execute(),
            subtitles
                ? TRACK
                : Promise.resolve(),
        ]);
        await output.finalize();
    }
    return {sendMessage,convert,exportVideo};
}
""".replace("SEND", send).replace("AUDIO", audio).replace("TRACK", track)


def compile_cases(folder, emission):
    roots = [folder / "joins" / side / "source" for side in ("original", "candidate")]
    for i, path in enumerate(roots):
        path.mkdir(parents=True)
        (path / "helper.mts").write_text(HELPER)
        (path / "entry.mts").write_text(module(i))
        config = path.parent / "config.json"
        config.write_text(json.dumps({"files": ["source/entry.mts", "source/helper.mts"],
                                      "compilerOptions": emission["properties"]["compiler"]["const"]["options"]}))
        subprocess.run(["pnpm", "exec", "tsc", "--project", config], check=True, timeout=60)
    return roots


def check_joins(cli, folder, validator, emission):
    roots = compile_cases(folder, emission)
    proc = subprocess.run([cli, "emission", "--runtime", *roots], capture_output=True, timeout=60)
    report = json.loads(proc.stdout)
    validator.validate(report)
    evidence = report["join_checks"]
    if (proc.returncode != 1 or report["status"] != "NOT_EQUIVALENT" or report["coverage"]["unresolved"]
            or report["evidence_kind"] != "runtime_loading_replay"
            or report["changes"][0]["replay"]["denied"] != "./helper.mjs"
            or not evidence["replay_matched"] or len(evidence["paths"]) != 3):
        raise RuntimeError(report)
    for edit in (dict(evidence, status="PROVEN_EQUIVALENT"), dict(evidence, abstract_rule={}),
                 dict(evidence, forecasts=evidence["forecasts"][1:]), dict(evidence, paths=[]),
                 dict(evidence, diagnostic="missing replay")):
        if validator.is_valid(dict(report, join_checks=edit)):
            raise RuntimeError("invalid join evidence accepted")
    script = Path(__file__).with_name("joins.js.fixture").read_text()
    for side, path in enumerate(roots):
        out = path.parent / "out"
        data = (out / "entry.mjs").read_bytes()
        for link in evidence["paths"]:
            file = report["async_probes"]["files"][link["file"]]
            site = file["sites"][link["site"]]
            if hashlib.sha256(data).hexdigest() != file["emitted_sha256"][side]:
                raise RuntimeError(file)
            context = link["path"]
            chat = site["callback"] == "sendEncryptedMessage"
            caller = context["caller_await"][side]
            group = data[slice(*context["group"][side])]
            if (chat != (context["shape"] == "collected_return")
                    or chat != bool(caller) or caller and data[slice(*caller)] != b"await broadcastMessage(message)"
                    or data[slice(*site["await_all"][side])] not in group
                    or data[slice(*site["calls"][side])] not in group
                    or data[slice(*context["observer"][side])] != (b"return true;" if chat else b"await output.finalize()")):
                raise RuntimeError(context)
        program = f"const side={side},forecasts={json.dumps(evidence['forecasts'])};\n" + script
        for engine in (["node", "--permission", f"--allow-fs-read={out}", "--input-type=module", "-"], ["bun", "-"]):
            subprocess.run(engine, input=program, cwd=out, text=True, timeout=15, check=True)
    print("Checked Promise.all observers and competing writes on Node and Bun")
