import collections
import graphlib
import json
import sys


def rank(report):
    modules = report["project"]["modules"]
    states = {p: m["initialization"] for p, m in modules.items()}
    dependencies = {
        p: {r["target"] for r in m["requests"]
            if r["kind"] not in ("dynamic", "module_url") and r["target"] in modules}
        for p, m in modules.items()
    }
    blockers = sorted(p for p, s in states.items()
                      if s["reason"] not in ("closed_initialization", "dependency_or_cycle"))
    roots = set(blockers)
    multiple = object()
    graph = graphlib.TopologicalSorter(dependencies)
    try:
        graph.prepare()
    except graphlib.CycleError:
        pass
    labels = {}
    counts = collections.Counter()
    shared = 0
    while graph.is_active():
        ready = graph.get_ready()
        for p in ready:
            label = p if p in roots else None
            for dep in dependencies[p]:
                other = labels[dep]
                if other is not None and label is not None and label != other:
                    label = multiple
                    break
                if other is not None:
                    label = other
            if (label is None) != (states[p]["closure"] == "MODEL_CHECKED"):
                raise ValueError(f"inconsistent closure for {p}")
            labels[p] = label
            if label is multiple:
                shared += 1
            elif label is not None:
                counts[label] += 1
        graph.done(*ready)

    cyclic = sorted(set(states) - labels.keys())
    if any(states[p]["closure"] == "MODEL_CHECKED" for p in cyclic):
        raise ValueError("cycle in checked closure")
    ranking = []
    for p in blockers:
        s = states[p]
        request = modules[p]["requests"][s["blocked_request"]] if "blocked_request" in s else None
        ranking.append({
            "module": p, "reason": s["reason"], "span": s.get("span"),
            "request": request["specifier"] if request else None,
            "only_blocker_for": counts[p],
        })
    return {
        "scope": "Planning only. Counts include the blocked module itself and assume its local or link obligations are discharged with unchanged static dependencies.",
        "semantic_model": report["semantic_model"],
        "emitted_snapshot": report["emitted_snapshot"],
        "policy": report["policy"],
        "multiple_blockers": shared,
        "cycles_or_dependents": cyclic,
        "blockers": sorted(ranking, key=lambda r: (-r["only_blocker_for"], r["module"])),
    }


if __name__ == "__main__":
    with open(sys.argv[1], encoding="utf-8") as source:
        print(json.dumps(rank(json.load(source)), indent=2))
