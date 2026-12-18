use super::{BTreeMap, BTreeSet, Json, Snapshot, json, probes, replay, sha256};

const WORKER: &str = concat!(
    include_str!("realm.mts"),
    "\n",
    include_str!("language.js.fixture")
);
const WORKERS: usize = 2;
const LIMIT: usize = 512;
const BATCH: usize = 24;
const BYTES: usize = 1_048_576;
const BATCHES: usize = 32;
const MODULES: usize = 32;
type Externals = BTreeMap<String, BTreeSet<String>>;

pub(super) fn limits() -> Json {
    json!({"workers":WORKERS,"jobs_drained":0,"pairs":LIMIT,"jobs_per_batch":BATCH,"batches":BATCHES,"batch_bytes":BYTES,"modules_per_graph":MODULES,
    "external_modules":32,"names_per_external":64,"targets":8,"arguments":6,"trials_per_pair":36,"guided_vectors":8,"vector_bytes":2048,"events_per_context":64,
    "guest_heap_mib":8,"guest_stack_kib":256,"interrupt_checks":128,"worker_seconds":5,"node_cpu_seconds":4,"node_heap_mib":64,"worker_address_space_mib":4096})
}

fn world(
    root: &str,
    tree: &Json,
    output: &Snapshot,
    externals: &mut Externals,
    pool: &mut BTreeMap<String, String>,
) -> Option<Json> {
    let mut pending = BTreeSet::from([root.to_owned()]);
    let mut files = BTreeMap::new();
    let mut edges = BTreeMap::new();
    let mut remaining = BYTES;
    while let Some(path) = pending.pop_first() {
        let id = format!("local:{path}");
        if files.contains_key(&id) {
            continue;
        }
        let info = &tree[&path];
        if files.len() >= MODULES || !info["barriers"].as_array()?.is_empty() || path.contains('\0')
        {
            return None;
        }
        let file = output.files.get(&path)?;
        let source = file.source().ok()?.text;
        remaining = remaining.checked_sub(source.len())?;
        if file.digest != info["sha256"] || source.contains('\0') {
            return None;
        }
        let mut links = BTreeMap::new();
        for edge in info["requests"].as_array()? {
            if edge["kind"] == "dynamic" {
                continue;
            }
            if !matches!(edge["kind"].as_str()?, "import" | "reexport" | "star")
                || edge.get("asset").is_some()
            {
                return None;
            }
            let key = edge["specifier"].as_str()?;
            if key.contains('\0') || key.len() > 1024 {
                return None;
            }
            let resolved = if let Some(target) = edge["target"].as_str() {
                pending.insert(target.to_owned());
                format!("local:{target}")
            } else {
                let names = externals.entry(key.to_owned()).or_default();
                for name in edge["names"].as_array()? {
                    let s = name.as_str()?;
                    if s.is_empty()
                        || s.len() > 64
                        || s.as_bytes()[0].is_ascii_digit()
                        || !s
                            .bytes()
                            .all(|c| c.is_ascii_alphanumeric() || matches!(c, b'_' | b'$'))
                    {
                        return None;
                    }
                    names.insert(s.to_owned());
                }
                if names.len() > 64 || externals.len() > 32 {
                    return None;
                }
                format!("external:{key}")
            };
            links.insert(key.to_owned(), resolved);
        }
        pool.entry(file.digest.clone())
            .or_insert_with(|| source.to_string());
        files.insert(id.clone(), file.digest.clone());
        edges.insert(id, links);
    }
    Some(json!({"root":format!("local:{root}"),"files":files,"edges":edges}))
}

struct Job {
    work: Json,
    pool: BTreeMap<String, String>,
}

fn prepare(path: &str, report: &Json, outputs: &[Snapshot; 2], change: &Json) -> Option<Job> {
    if change["exports"].as_array()?.is_empty() {
        return None;
    }
    let mut pool = BTreeMap::new();
    let mut externals = Externals::new();
    let mut worlds = Vec::new();
    for (i, output) in outputs.iter().enumerate() {
        worlds.push(world(
            path,
            &report["graph"]["trees"][i],
            output,
            &mut externals,
            &mut pool,
        )?);
    }
    let names = change["exports"]
        .as_array()?
        .iter()
        .filter(|t| t["modifier"] == false && t["arity"] != 0)
        .filter_map(|t| t["name"].as_str())
        .collect::<Vec<_>>();
    let mut inputs = if names.is_empty() {
        parity_core::ApplicationInputs::default()
    } else {
        let [a, b] = outputs;
        parity_core::application_inputs(
            [
                a.files.get(path)?.source().ok()?.text,
                b.files.get(path)?.source().ok()?.text,
            ],
            &names,
        )
    };
    inputs.tuples.retain(|(request, name)| {
        externals
            .get(request)
            .is_some_and(|keys| keys.contains(name))
            && request != "react/jsx-runtime"
    });
    let work = json!({"tuples":inputs.tuples,"inputs":inputs.vectors,"entry":path,"kinds":change["kinds"],"exports":change["exports"],"worlds":worlds,"externals":externals});
    Some(Job { work, pool })
}

#[derive(Default)]
struct Batch {
    items: Vec<Json>,
    pool: BTreeMap<String, String>,
    bytes: usize,
}

impl Batch {
    fn insert(&mut self, job: Job) -> Result<(), Job> {
        let bytes = serde_json::to_vec(&job.work).expect("job").len()
            + 1
            + job
                .pool
                .iter()
                .filter(|(k, _)| !self.pool.contains_key(*k))
                .map(|(k, v)| k.len() + 4 + serde_json::to_vec(v).expect("source").len())
                .sum::<usize>();
        if self.items.len() == BATCH || self.bytes + bytes + 32 > BYTES {
            return Err(job);
        }
        self.items.push(job.work);
        self.pool.extend(job.pool);
        self.bytes += bytes;
        Ok(())
    }

    fn run(self) -> Result<Vec<Json>, String> {
        let request = json!({"jobs":self.items,"pool":self.pool}).to_string();
        if request.len() > BYTES {
            return Err("language worker byte limit".into());
        }
        let mut diagnostics = json!({});
        let result = probes::run_node(
            WORKER,
            &request,
            &mut diagnostics,
            Some(replay::workspace()?),
        )?;
        let rows = result["results"]
            .as_array()
            .filter(|a| a.len() == self.items.len())
            .ok_or("missing observations")?;
        if result["wasm_sha256"] != replay::ENGINE || !result["node"].is_string() {
            return Err("unrecognized language worker".into());
        }
        let digest = sha256(WORKER.as_bytes());
        let mut findings = Vec::new();
        for (job, row) in self.items.iter().zip(rows) {
            if row.is_null() {
                continue;
            }
            if !job["exports"]
                .as_array()
                .expect("targets")
                .contains(&row["target"])
                || row["original"] == row["candidate"]
                || row["prefix"].as_array().is_none_or(|a| a.len() > 64)
            {
                return Err("invalid language observation".into());
            }
            let target = &row["target"];
            let input = &row["input"];
            if matches!(row["profile"].as_str(), Some("guided" | "reads" | "tuple")) {
                if !job["inputs"]
                    .as_array()
                    .is_some_and(|xs| xs.contains(input))
                    || input["name"] != target["name"]
                    || input["arguments"].as_array().map(Vec::len)
                        != target["arity"]
                            .as_u64()
                            .and_then(|x| usize::try_from(x).ok())
                {
                    return Err("invalid generated argument binding".into());
                }
            } else if !input.is_null() {
                return Err("unexpected generated argument binding".into());
            }
            let graphs = job["worlds"]
                .as_array()
                .expect("worlds")
                .iter()
                .map(|w| &w["files"])
                .collect::<Vec<_>>();
            findings.push(json!({
                "kind":"language_effect","entry":job["entry"],"export":target["name"],
                "declarations":target["declarations"],"arity":target["arity"],"profile":row["profile"],"arguments":input["arguments"],"tuple_bindings":if row["profile"]=="tuple"{job["tuples"].clone()}else{json!([])},
                "graphs":graphs,"externals":job["externals"],"prefix":row["prefix"],
                "original":row["original"],"candidate":row["candidate"],"node":result["node"],
                "worker_sha256":digest,"wasm_sha256":replay::ENGINE,
            "scope":"First differing synchronous event on an emitted public entry under the recorded synthetic host. Both orders replayed. No production reachability claim."}));
        }
        Ok(findings)
    }
}

#[derive(Default)]
struct Search {
    findings: Vec<Json>,
    pending: std::collections::VecDeque<std::thread::JoinHandle<Result<Vec<Json>, String>>>,
    scheduled: usize,
    batches: usize,
    failed: usize,
    skipped: usize,
}

impl Search {
    fn flush(&mut self, batch: Batch) {
        if batch.items.is_empty() {
            return;
        }
        self.scheduled += batch.items.len();
        self.batches += 1;
        if self.pending.len() == WORKERS {
            self.collect_next();
        }
        match std::thread::Builder::new().spawn(move || batch.run()) {
            Ok(worker) => self.pending.push_back(worker),
            Err(_) => self.failed += 1,
        }
    }

    fn collect_next(&mut self) {
        if let Some(worker) = self.pending.pop_front() {
            match worker.join() {
                Ok(Ok(rows)) => self.findings.extend(rows),
                _ => self.failed += 1,
            }
        }
    }
}

pub(super) fn find(report: &mut Json, outputs: &[Snapshot; 2], prior: &[Json]) -> Vec<Json> {
    let start = std::time::Instant::now();
    let mut search = Search::default();
    let mut batch = Batch::default();
    let mut truncated = false;
    let mut counts = BTreeMap::new();
    let patterns = report["graph"]["patterns"]
        .as_object()
        .expect("classified modules");
    for change in patterns.values() {
        for kind in change["kinds"].as_array().expect("pattern kinds") {
            *counts
                .entry(kind.as_str().expect("pattern"))
                .or_insert(0usize) += 1;
        }
    }
    for (path, change) in patterns {
        if prior.iter().any(|row| row["entry"] == *path) {
            continue;
        }
        if search.scheduled + batch.items.len() == LIMIT || search.batches == BATCHES {
            truncated = true;
            break;
        }
        let Some(job) = prepare(path, report, outputs, change) else {
            search.skipped += 1;
            continue;
        };
        if let Err(job) = batch.insert(job) {
            search.flush(std::mem::take(&mut batch));
            if search.batches == BATCHES {
                truncated = true;
                break;
            }
            if batch.insert(job).is_err() {
                search.skipped += 1;
            }
        }
    }
    search.flush(batch);
    while !search.pending.is_empty() {
        search.collect_next();
    }
    report["language_search"] = json!({
        "duration_ms":start.elapsed().as_secs_f64()*1000.,"patterns":counts,
        "classified":patterns.len(),"skipped":search.skipped,"scheduled":search.scheduled,
        "confirmed":search.findings.len(),"batches":search.batches,
        "failed_batches":search.failed,"truncated":truncated
    });
    search.findings
}
