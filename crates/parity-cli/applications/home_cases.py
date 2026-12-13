from copy import deepcopy
import json

from jsonschema import Draft202012Validator

from browser_cases import reject
from home_evidence import PICKER, SELECT, check_action, check_boundary, compare_locales, evidence_id, link_proof
from home_gate import HERE, digest
from home_locales import LOCALES, OPTIONS
from home_verdict import SCHEMA, validators


def check_locales():
    samples = []
    rendering = []
    for i, locale in enumerate(LOCALES):
        script = json.dumps({"@graph": [{"inLanguage": locale}, {}, {"inLanguage": locale}]})
        rendering.append({"locale": locale, "jsonLd": digest(script.encode())})
        view = {"lang": locale, "title": "Page", "description": "D", "heading": "H", "text": "T",
                "links": [["/", None, None]], "scripts": [script], "label": "Select", "language": OPTIONS[i],
                "cookies": [locale] if i else [], "options": OPTIONS}
        samples.append({"path": "/" + (locale if i else ""), "locale": locale, "view": view, "blocked": [], "errors": []})
    pair = [{"locales": samples}, {"locales": deepcopy(samples)}]
    if {row["status"] for row in compare_locales(pair, rendering)} != {"TESTED_ONLY"}:
        raise RuntimeError("Browser samples received excessive credit")
    pair[1]["locales"][2]["view"]["title"] = "New"
    if compare_locales(pair, rendering)[2] != {"locale": "de", "status": "NOT_EQUIVALENT", "changed_fields": ["title"]}:
        raise RuntimeError("Missed localized title difference")
    reject(compare_locales, pair, rendering[:-1])
    for edit in ({"scripts": []}, {"cookies": []}, {"options": OPTIONS[::-1]}, {"language": "other"}):
        copy = deepcopy(pair)
        copy[1]["locales"][2]["view"].update(edit)
        reject(compare_locales, copy, rendering)


def check_attachments():
    owners = ["a", "b"]
    targets = ["c", "d"]
    changes = {PICKER: {"emitted_sha256": owners}, SELECT: {"emitted_sha256": targets}}
    sites = [{"binding": "LanguageSelect", "key": "LanguageSelect", "kind": kind,
              "import": {"owner": PICKER, "target": SELECT, "specifier": "./language-select",
                         "owner_sha256": owners[i], "target_sha256": targets[i]}}
             for i, kind in enumerate(("then", "await"))]
    match = {"path": PICKER, "emitted_sha256": owners, "sites": sites}
    binding = {key: key for key in ("assumptions", "compiler", "emitted_snapshot_sha256", "parity",
                                    "semantic_model", "snapshot_sha256", "specification_revision")}
    binding["loader_checks"] = {"analysis": {"matches": [match], "truncated": False}}
    runtime = dict(deepcopy(binding), status="UNSUPPORTED", origin="test")
    artifact = b"binding test"
    certificate = {"action": "--emit-lean", "namespace": "Parity.Lazy.B" + evidence_id(binding),
                   "theorems": 1, "sha256": digest(artifact), "axioms": []}
    proof = {"status": "PROVEN_EQUIVALENT", "assumptions": [], "scope": "callback", "origin": "test",
             "application_status": "UNSUPPORTED", "binding": binding, "binding_sha256": evidence_id(binding),
             "proof_artifact": certificate}
    link_proof(runtime, changes, "loader", proof, artifact)
    reject(link_proof, runtime, changes, "loader", proof, artifact + b"extra")
    for key in ("assumptions", "snapshot_sha256", "emitted_snapshot_sha256", "compiler"):
        reject(link_proof, dict(runtime, **{key: "other"}), changes, "loader", proof, artifact)
    for edit in ({"theorems": 0}, {"axioms": ["untrusted"]}, {"namespace": "other"}):
        reject(link_proof, runtime, changes, "loader", dict(proof, proof_artifact=dict(certificate, **edit)), artifact)
    reject(link_proof, runtime, {**changes, SELECT: {"emitted_sha256": owners}}, "loader", proof, artifact)


def check_home():
    Draft202012Validator.check_schema(json.loads((HERE.parent / "home-verdict.schema.json").read_bytes()))
    schema = validators()["home-verdict"]
    blocked = {"schema_version": SCHEMA, "status": "INCONCLUSIVE", "diagnostic": "Missing build"}
    schema.validate(blocked)
    if schema.is_valid(dict(blocked, status="NOT_EQUIVALENT")):
        raise RuntimeError("A diagnostic cannot serve as a witness")
    check_locales()
    check_attachments()
    options = {"maxAge": 31536000, "sameSite": "lax", "path": "/"}
    action = {"invalidRejectedBeforeRead": 10, "propagated": ["get", "set"],
              "writes": [["locale", locale, options] for locale in LOCALES]}
    check_action(action)
    reject(check_action, dict(action, propagated=["get"]))
    sides = [{"observations": [{"events": [event, ["retry"]], "errors": [], "alert": "Reference: demo", "home": "/"}
                               for _ in range(3)]} for event in (["console", True], ["window", True, True])]
    check_boundary({"scope": "controlled", "sides": sides})
    sides[1]["observations"][2]["events"] = [["window", False, True], ["retry"]]
    reject(check_boundary, {"scope": "controlled", "sides": sides})
    print("Checked homepage observation scopes, locale coverage, changed targets, stale proof bindings and error identity")
