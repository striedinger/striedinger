mod solver;
use super::{BTreeMap, BTreeSet, Json, Snapshot, json, probes, replay, sha256};
use parity_core::PathQuery;

const WORKER: &str = concat!(
    include_str!("realm.mts"),
    "\n",
    include_str!("language.js.fixture")
);
const WORKERS: usize = 2;
const LIMIT: usize = 512;
const BATCH: usize = 16;
const BYTES: usize = 1_048_576;
const BATCHES: usize = 32;
const MODULES: usize = 32;
type Externals = BTreeMap<String, BTreeSet<String>>;

pub(super) fn limits() -> Json {
    json!({"workers":WORKERS,"jobs_drained":0,"pairs":LIMIT,"jobs_per_batch":BATCH,"batches":BATCHES,"batch_bytes":BYTES,"modules_per_graph":MODULES,
    "external_modules":32,"names_per_external":64,"targets":8,"arguments":6,"trials_per_pair":66,"call_vectors":6,"call_depth":6,"call_contexts":32,"call_node_visits":32768,"receiver_trials_per_pass":6,"url_sites_per_graph":64,"queries_per_pair":4,"query_bytes":4096,"solver_fields":6,"solver_ms":100,"solver_memory_mb":128,"solver_rlimit":250_000,"queries_per_process":12,"solver_process_seconds":2,"guided_vectors":8,"vector_bytes":2048,"events_per_context":64,
    "guest_heap_mib":8,"guest_stack_kib":256,"interrupt_checks":128,"worker_seconds":5,"node_cpu_seconds":4,"node_heap_mib":64,"worker_address_space_mib":4096})
}

fn lower_urls(
    path: &str,
    source: &str,
    info: &Json,
    urls: &mut Vec<Json>,
) -> Option<(String, String)> {
    let base = format!("https://parity.invalid/{}", sha256(path.as_bytes()));
    let mut text = String::with_capacity(source.len());
    let mut cursor = 0;
    let mut ranges = info["url_bases"].as_array()?.iter();
    for edge in info["requests"]
        .as_array()?
        .iter()
        .filter(|x| x["kind"] == "module_url")
    {
        if urls.len() >= 64 {
            return None;
        }
        let span = ranges.next()?;
        let start = usize::try_from(span[0].as_u64()?).ok()?;
        let end = usize::try_from(span[1].as_u64()?).ok()?;
        if start >= end {
            return None;
        }
        text.push_str(source.get(cursor..start)?);
        text.push_str("(\"");
        text.push_str(&base);
        text.push_str("\")");
        cursor = end;
        urls.push(json!([base, edge["specifier"]]));
    }
    if ranges.next().is_some() {
        return None;
    }
    text.push_str(source.get(cursor..)?);
    Some((text, base))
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
    let mut bases = BTreeMap::new();
    let mut urls = Vec::new();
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
            if matches!(edge["kind"].as_str(), Some("dynamic" | "module_url")) {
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
        let key = if info.get("url_bases").is_some() {
            let (text, base) = lower_urls(&path, source, info, &mut urls)?;
            let key = sha256(text.as_bytes());
            bases.insert(
                id.clone(),
                json!({"base":base,"sha256":key,"original":file.digest}),
            );
            pool.entry(key.clone()).or_insert(text);
            key
        } else {
            pool.entry(file.digest.clone())
                .or_insert_with(|| source.to_owned());
            file.digest.clone()
        };
        files.insert(id.clone(), key);
        edges.insert(id, links);
    }
    Some(
        json!({"root":format!("local:{root}"),"files":files,"edges":edges,"bases":bases,"urls":urls}),
    )
}

struct Job {
    queries: Vec<PathQuery>,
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
    let urls = worlds
        .iter()
        .flat_map(|w| w["urls"].as_array().expect("requests"))
        .collect::<Vec<_>>();
    if !urls.is_empty() && report["bundler_urls"] != true {
        return None;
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
    let work = json!({"calls":inputs.calls,"receivers":inputs.receivers,"urls":urls,"tuples":inputs.tuples,"inputs":inputs.vectors,"entry":path,"kinds":change["kinds"],"exports":change["exports"],"worlds":worlds,"externals":externals});
    Some(Job {
        work,
        pool,
        queries: inputs.queries,
    })
}

#[derive(Default)]
struct Batch {
    queries: Vec<Vec<PathQuery>>,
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
        self.queries.push(job.queries);
        self.items.push(job.work);
        self.pool.extend(job.pool);
        self.bytes += bytes;
        Ok(())
    }

    fn execute(&self, items: &[&Json]) -> Result<Json, String> {
        let request = json!({"jobs":items,"pool":self.pool}).to_string();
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
        result["results"]
            .as_array()
            .filter(|a| a.len() == items.len())
            .ok_or("missing observations")?;
        if result["wasm_sha256"] != replay::ENGINE || !result["node"].is_string() {
            return Err("unrecognized language worker".into());
        }
        Ok(result)
    }

    fn run(mut self) -> Result<Outcome, String> {
        let mut result = self.execute(&self.items.iter().collect::<Vec<_>>())?;
        let mut stats = solver::Stats::default();
        let selected = solver::propose(
            &mut self.items,
            &self.queries,
            result["results"].as_array().expect("validated rows"),
            &mut stats,
        );
        if !selected.is_empty() {
            let jobs = selected.iter().map(|i| &self.items[*i]).collect::<Vec<_>>();
            match self.execute(&jobs) {
                Ok(mut extra) if extra["node"] == result["node"] => {
                    for (j, i) in selected.into_iter().enumerate() {
                        result["results"][i] = extra["results"][j].take();
                    }
                }
                _ => stats.failed_replays += 1,
            }
        }
        let rows = result["results"].as_array().expect("validated rows");
        let digest = sha256(WORKER.as_bytes());
        let mut findings = Vec::new();
        let mut blocked = Vec::new();
        for (job, row) in self.items.iter().zip(rows) {
            if row == "initialization" {
                blocked.push(job["entry"].clone());
                continue;
            }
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
            if matches!(
                row["profile"].as_str(),
                Some("guided" | "reads" | "tuple" | "receiver" | "flow")
            ) {
                if row["profile"] == "receiver"
                    && !job["receivers"]
                        .as_array()
                        .is_some_and(|rs| rs.contains(&json!([target["name"], row["slot"]])))
                {
                    return Err("invalid receiver slot".into());
                }
                let group = if row["profile"] == "flow" {
                    "calls"
                } else {
                    "inputs"
                };
                if !job[group].as_array().is_some_and(|xs| xs.contains(input))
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
                .map(|w| {
                    let mut files = w["files"].clone();
                    for (id, record) in w["bases"].as_object().expect("URL bases") {
                        files[id] = record["original"].clone();
                    }
                    files
                })
                .collect::<Vec<_>>();
            findings.push(json!({
                "kind":"language_effect","entry":job["entry"],"export":target["name"],
                "declarations":target["declarations"],"arity":target["arity"],"profile":row["profile"],"receiver_slot":row["slot"],"arguments":input["arguments"],"tuple_bindings":if row["profile"]=="tuple"{job["tuples"].clone()}else{json!([])},
                "call_path":if row["profile"]=="flow"{json!({"module_sha256":input["module_sha256"],"calls":input["calls"]})}else{Json::Null},"path_query_sha256":input["query"],"graphs":graphs,"url_bases":[job["worlds"][0]["bases"],job["worlds"][1]["bases"]],"externals":job["externals"],"prefix":row["prefix"],
                "original":row["original"],"candidate":row["candidate"],"node":result["node"],
                "worker_sha256":digest,"wasm_sha256":replay::ENGINE,
            "scope":"First differing synchronous event on an emitted public entry under the recorded synthetic host. Both orders replayed. No production reachability claim."}));
        }
        Ok((findings, stats, blocked))
    }
}

type Outcome = (Vec<Json>, solver::Stats, Vec<Json>);

#[derive(Default)]
struct Search {
    solver: solver::Stats,
    url_pairs: usize,
    call_vectors: usize,
    call_pairs: usize,
    findings: Vec<Json>,
    blocked: Vec<Json>,
    pending: std::collections::VecDeque<std::thread::JoinHandle<Result<Outcome, String>>>,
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
        for job in &batch.items {
            let count = job["calls"].as_array().expect("call inputs").len();
            self.call_vectors += count;
            self.call_pairs += usize::from(count > 0);
        }
        self.url_pairs += batch
            .items
            .iter()
            .filter(|x| x["urls"].as_array().is_some_and(|a| !a.is_empty()))
            .count();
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
                Ok(Ok((rows, stats, blocked))) => {
                    self.blocked.extend(blocked);
                    self.findings.extend(rows);
                    self.solver.merge(&stats);
                }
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
    let solver = search.solver;
    let version = if solver.queries == 0 {
        Json::Null
    } else {
        json!(crate::version("z3", &["--version"]))
    };
    report["language_search"] = json!({
        "initialization_blocked":search.blocked,
        "call_search":{"pairs":search.call_pairs,"vectors":search.call_vectors,"confirmed":search.findings.iter().filter(|x|x["profile"]=="flow").count()},
        "url_pairs":search.url_pairs,"path_search":{"z3":version,"queries":solver.queries,"unsat":solver.unsat,"failed":solver.failed,
        "vectors":solver.vectors,"pairs":solver.pairs,"failed_replays":solver.failed_replays,
        "confirmed":search.findings.iter().filter(|x|!x["path_query_sha256"].is_null()).count()},
        "duration_ms":start.elapsed().as_secs_f64()*1000.,"patterns":counts,
        "classified":patterns.len(),"skipped":search.skipped,"scheduled":search.scheduled,
        "confirmed":search.findings.len(),"batches":search.batches,
        "failed_batches":search.failed,"truncated":truncated
    });
    search.findings
}
