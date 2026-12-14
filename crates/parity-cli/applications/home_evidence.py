import json

from browser_build import classify
from home_gate import CANDIDATE, ENTRY, ORIGINAL, PIN, SNAPSHOTS, digest
from home_locales import LOCALES, OPTIONS
from loading_evidence import verify_loading
from pr_gate import verify_descriptors


SCRIPT = "components/json-ld.js"
PICKER = "components/language-picker.js"
SELECT = "components/language-select.js"
SAVE = "components/save-locale.js"
ERROR = "components/tool-error.js"
REMAINING = {
    SCRIPT: "Client props, hydration and other consumers of the descriptor.",
    PICKER: "Preload, focus, rendering, cache and rejection behavior beyond the sampled interactions.",
    SELECT: "All input and completion schedules, error recovery and navigation.",
    SAVE: "New server entry point, transport, authority, persistence and arbitrary failures.",
    ERROR: "Error reachability, navigation, retries and observation beyond the mounted sample.",
}


def evidence_id(data):
    return digest(json.dumps(data, sort_keys=True, ensure_ascii=False, separators=(",", ":")).encode())


def changed_modules(runtime, emitted):
    if (runtime["snapshot_sha256"] != SNAPSHOTS or runtime["origin"]["commit"] != ORIGINAL
            or runtime["origin"]["root"] != "apps/web" or runtime["status"] != "UNSUPPORTED"):
        raise ValueError("Unexpected application comparison")
    verify_descriptors(runtime)
    verify_loading(runtime)
    row, = [r for r in runtime["routes"]["by_entry"] if r["path"] == ENTRY]
    linked = SELECT in row["different"]
    different = [SCRIPT, SELECT] if linked else [SCRIPT]
    if (row["present"] != [True, True] or row["different"] != different
            or row["unresolved"] != sorted(REMAINING.keys() - set(different))
            or len(row["changed"]) != 15 or row["modules"] != 29):
        raise ValueError("Unexpected homepage inventory")
    for files, pin, tree in zip(emitted, PIN, runtime["routes"]["trees"], strict=True):
        if (digest(json.dumps(files, sort_keys=True).encode()) != pin or
                set(files) != set(tree["entries"][ENTRY]["modules"]) | {"i18n.js"}):
            raise ValueError("Unexpected replay modules")
    changes = {}
    for item in runtime["changes"]:
        path = item["runtime_path"]
        if not any(path in files for files in emitted):
            continue
        if (path in changes or item["emitted_sha256"] != [files.get(path) for files in emitted]
                or (path == SCRIPT and (item["method"] != "descriptor_replay" or item["status"] != "NOT_EQUIVALENT"))
                or (path == SELECT and linked and (item["status"] != "NOT_EQUIVALENT"
                    or item["method"] != "loading_replay" or item["replay"]["side"] != 1
                    or item["replay"]["denied"] != "./save-locale"))
                or (path in REMAINING and path not in different and item["status"] != "UNSUPPORTED")
                or (path not in REMAINING and (item["status"] != "PROVEN_EQUIVALENT"
                    or item["method"] not in ("byte_identity", "binding_identity")))):
            raise ValueError("Unexpected change for " + path)
        changes[path] = item
    if sorted(changes) != row["changed"]:
        raise ValueError("Incomplete homepage comparison")
    return changes


def matched_site(runtime, changes, name, proof, artifact, path):
    section = name + "_checks"
    expected = {k: runtime[k] for k in ("assumptions", "compiler", "emitted_snapshot_sha256", "parity",
                                        "semantic_model", "snapshot_sha256", "specification_revision")}
    expected[section] = {k: v for k, v in runtime[section].items() if k != "duration_ms"}
    analysis = expected[section]["analysis"]
    matches = analysis["matches"]
    certificate = proof["proof_artifact"]
    namespace = "Parity." + {"script": "Script", "loader": "Lazy", "stderr": "Stderr"}[name] + ".B" + evidence_id(expected)
    if (certificate["namespace"] != namespace or proof["status"] != "PROVEN_EQUIVALENT" or proof["origin"] != runtime["origin"]
            or proof["application_status"] != runtime["status"] or proof["binding"] != expected
            or proof["binding_sha256"] != evidence_id(expected) or analysis["truncated"]
            or certificate["sha256"] != digest(artifact) or certificate["axioms"] != []
            or certificate["theorems"] != len(matches) or certificate["action"] != "--emit-lean"):
        raise ValueError("Unexpected proof binding for " + name)
    (index, match), = [(i, pair) for i, pair in enumerate(matches) if pair["path"] == path]
    if match["emitted_sha256"] != changes[path]["emitted_sha256"]:
        raise ValueError("Different proof site")
    return match["sites"], {"status": proof["status"], "scope": proof["scope"], "assumptions": proof["assumptions"],
            "report": name + ".json", "binding_sha256": proof["binding_sha256"],
            "theorem": certificate["namespace"] + ".checked" + str(index)}


def link_proof(runtime, changes, name, proof, artifact):
    path = {"script": SCRIPT, "loader": PICKER}[name]
    sites, receipt = matched_site(runtime, changes, name, proof, artifact, path)
    for i, site in enumerate(sites):
        if name == "script":
            if (site["export"], site["prop"], site["channel"]) != ("JsonLd", "value", ("raw", "children")[i]):
                raise ValueError("Different script export or channel")
        else:
            request = site["import"]
            if (site["binding"] != "LanguageSelect" or site["key"] != "LanguageSelect"
                    or site["kind"] != ("then", "await")[i] or request["target"] != SELECT
                    or request["owner"] != PICKER or request["specifier"] != "./language-select"
                    or request["owner_sha256"] != changes[path]["emitted_sha256"][i]
                    or request["target_sha256"] != changes[SELECT]["emitted_sha256"][i]):
                raise ValueError("Different lazy import")
    return receipt


def compare_locales(builds, rendering):
    left, right = builds
    observations = []
    for i, (locale, node, a, b) in enumerate(zip(LOCALES, rendering, left["locales"], right["locales"], strict=True)):
        for sample in (a, b):
            view = sample["view"]
            script, = view["scripts"]
            graph = json.loads(script)["@graph"]
            if (sample["locale"] != locale or sample["path"] != ("/" if locale == "en" else "/" + locale)
                    or sample["blocked"] or sample["errors"] or view["lang"] != locale
                    or not all(view[key] for key in ("title", "description", "heading", "text", "links", "label"))
                    or view["cookies"] != ([] if locale == "en" else [locale])
                    or view["language"].strip() != OPTIONS[i] or view["options"] != OPTIONS
                    or node["locale"] != locale or digest(script.encode()) != node["jsonLd"]
                    or graph[0]["inLanguage"] != locale or graph[2]["inLanguage"] != locale):
                raise ValueError("Incomplete locale view for " + locale)
        fields = sorted(k for k in a["view"].keys() | b["view"].keys()
                        if k not in a["view"] or k not in b["view"] or a["view"][k] != b["view"][k])
        observations.append({"locale": locale, "changed_fields": fields,
                             "status": "NOT_EQUIVALENT" if fields else "TESTED_ONLY"})
    return observations


def check_boundary(boundary):
    before, after = boundary["sides"]
    pairs = list(zip(before["observations"], after["observations"], strict=True))
    if len(pairs) != 3:
        raise ValueError("Expected three independent boundary mounts per side")
    for a, b in pairs:
        if (a["errors"] or b["errors"] or a["events"] != [["console", True], ["retry"]]
                or b["events"] != [["window", True, True], ["retry"]] or a["alert"] != b["alert"]
                or "Reference: demo" not in a["alert"] or a["home"] != "/" or b["home"] != "/"):
            raise ValueError("Unexpected error boundary observations")
    return {"status": "NOT_EQUIVALENT", "scope": boundary["scope"],
            "trace": [item["events"] for item in pairs[0]], "evidence": "boundary.json"}


def check_action(sample):
    options = {"maxAge": 31536000, "path": "/", "sameSite": "lax"}
    if sample != {"invalidRejectedBeforeRead": 10, "propagated": ["get", "set"],
                  "writes": [["locale", locale, options] for locale in LOCALES]}:
        raise ValueError("Unexpected server cookie action")
    return {"status": "TESTED_ONLY", "scope": "Candidate only. Eight writes, ten invalid values and two jar failures.",
            "evidence": "node.json#/observations/action"}


def locale_witness(browser):
    builds = browser["builds"]
    if [build["revision"] for build in builds] != [ORIGINAL, CANDIDATE]:
        raise ValueError("Unexpected build revisions")
    observations = classify([build["runs"] for build in builds])
    if (observations != browser["observations"] or observations["abort"]["final"] != "NOT_EQUIVALENT"
            or browser["status"] != "NOT_EQUIVALENT"):
        raise ValueError("Missing production witness")
    return {"status": "NOT_EQUIVALENT", "scope": browser["scope"], "evidence": "production/browser.json",
            "input": "Visit /?from=test#intro without Cookie Store, abort Next action POSTs, choose Español.",
            "observed": [build["runs"][2]["final"] for build in builds], "scenarios": observations}
