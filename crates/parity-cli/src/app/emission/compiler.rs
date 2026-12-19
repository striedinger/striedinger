use super::{Json, Snapshot, json, sha256};
use std::{
    collections::BTreeSet,
    env, fs,
    io::{self, Read},
    path::{Component, Path, PathBuf},
    process::{Command, Stdio},
    time::Instant,
};

pub(super) const BINARY: &str = "4f2de678286401759b3fb4475bafe35b8f32b4b3a07d92642bbf37eadc9b34a4";
pub(super) const LIBRARIES: &str =
    "5ea718c4cb8821451f1c65518847d16124f5cf75a466681bd1c0b0f653917e56";

pub(super) fn options() -> Json {
    json!({
        "target":"ESNext","module":"ESNext","moduleDetection":"force","jsx":"react-jsx",
        "isolatedModules":true,"verbatimModuleSyntax":true,"allowJs":true,
        "noCheck":true,"noResolve":true,"noEmitOnError":true,"types":[],
        "outDir":"out","rootDir":"source","newLine":"lf"
    })
}

fn read(path: &Path, limit: u64) -> io::Result<Vec<u8>> {
    if !path.is_file() {
        return Err(io::Error::other("expected a regular toolchain file"));
    }
    let mut data = vec![];
    fs::File::open(path)?
        .take(limit + 1)
        .read_to_end(&mut data)?;
    if data.len() as u64 > limit {
        return Err(io::Error::other("toolchain input too large"));
    }
    Ok(data)
}

fn install(to: &Path) -> io::Result<()> {
    let source = env::var_os("PARITY_TYPESCRIPT_LIB").map_or_else(
        || {
            Path::new(env!("CARGO_MANIFEST_DIR"))
                .join("../../node_modules/typescript/../@typescript/typescript-linux-x64/lib")
        },
        PathBuf::from,
    );
    if !source.is_absolute() {
        return Err(io::Error::other("PARITY_TYPESCRIPT_LIB must be absolute"));
    }
    let binary = read(&source.join("tsc"), 32 * 1024 * 1024)?;
    if sha256(&binary) != BINARY {
        return Err(io::Error::other("unrecognized TypeScript executable"));
    }
    let mut manifest = Vec::new();
    let mut remaining = 8 * 1024 * 1024;
    for entry in fs::read_dir(&source)? {
        let name = entry?.file_name();
        let Some(name) = name
            .to_str()
            .filter(|n| n.starts_with("lib") && n.ends_with(".d.ts"))
        else {
            continue;
        };
        if manifest.len() >= 108 {
            return Err(io::Error::other("unexpected TypeScript libraries"));
        }
        let data = read(&source.join(name), remaining)?;
        remaining -= data.len() as u64;
        manifest.push((name.to_owned(), sha256(&data)));
        fs::write(to.join(name), data)?;
    }
    manifest.sort_unstable();
    if sha256(&serde_json::to_vec(&manifest)?) != LIBRARIES {
        return Err(io::Error::other("unrecognized TypeScript libraries"));
    }
    let path = to.join("tsc");
    fs::write(&path, binary)?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(path, fs::Permissions::from_mode(0o500))?;
    }
    Ok(())
}

fn prepare() -> io::Result<tempfile::TempDir> {
    if !cfg!(all(target_os = "linux", target_arch = "x86_64")) {
        return Err(io::Error::other("requires Linux x86-64"));
    }
    let mut builder = tempfile::Builder::new();
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        builder.permissions(fs::Permissions::from_mode(0o700));
    }
    let dir = builder.prefix("parity-").tempdir_in("/tmp")?;
    install(dir.path())?;
    Ok(dir)
}

fn module(name: &str) -> bool {
    !name.ends_with(".d.ts")
        && !name.ends_with(".d.mts")
        && matches!(
            name.rsplit_once('.'),
            Some((_, "ts" | "tsx" | "mts" | "js" | "jsx" | "mjs"))
        )
}

fn stage(tree: &Snapshot, folder: &Path) -> io::Result<BTreeSet<String>> {
    fs::create_dir(folder)?;
    let mut inputs = vec![];
    let mut expected = BTreeSet::new();
    for (runtime, file) in &tree.files {
        let name = &file.path;
        if !module(name) {
            continue;
        }
        if name.contains(['\\', ':'])
            || name.contains("${")
            || Path::new(name)
                .components()
                .any(|c| !matches!(c, Component::Normal(_)))
        {
            return Err(io::Error::other(format!(
                "unsupported compiler path {name}"
            )));
        }
        let source = file.declaration_source().ok_or_else(|| {
            io::Error::other(format!("expected UTF-8 module up to 64 KiB at {name}"))
        })?;
        let path = folder.join("source").join(name);
        fs::create_dir_all(path.parent().expect("source parent"))?;
        fs::write(path, source.text)?;
        inputs.push(format!("source/{name}"));
        expected.insert(runtime.clone());
    }
    if inputs.is_empty() {
        return Err(io::Error::other("no runtime modules"));
    }
    fs::write(
        folder.join("config.json"),
        serde_json::to_vec(&json!({"compilerOptions":options(),"files":inputs}))?,
    )?;
    Ok(expected)
}

pub(crate) fn single(tree: &Snapshot, report: &mut Json) -> Result<Snapshot, String> {
    report["compiler"] = json!({"version":"7.0.2","platform":"linux-x64","sha256":BINARY,"libraries_sha256":LIBRARIES,"options":options()});
    let dir = prepare().map_err(|e| format!("TypeScript 7.0.2 toolchain: {e}"))?;
    compile(tree, dir.path(), "implementation", report, None, None)
}

pub(super) fn pair(
    trees: &[Snapshot; 2],
    report: &mut Json,
    collect_routes: bool,
    mut namespaces: Option<&mut [parity_core::NamespaceIndex; 2]>,
) -> Result<([Snapshot; 2], Option<super::routes::Indexed>), String> {
    let dir = prepare().map_err(|e| format!("TypeScript 7.0.2 toolchain: {e}"))?;
    let mut routes = collect_routes.then(<[parity_core::RouteIndex; 2]>::default);
    let before = compile(
        &trees[0],
        dir.path(),
        "original",
        report,
        routes.as_mut().map(|r| &mut r[0]),
        namespaces.as_mut().map(|n| &mut n[0]),
    )?;
    let after = compile(
        &trees[1],
        dir.path(),
        "candidate",
        report,
        routes.as_mut().map(|r| &mut r[1]),
        namespaces.map(|n| &mut n[1]),
    )?;
    let outputs = [before, after];
    let routes = routes
        .map(|indices| super::routes::capture(indices, &outputs))
        .transpose()?;
    Ok((outputs, routes))
}

fn compile(
    tree: &Snapshot,
    root: &Path,
    side: &str,
    report: &mut Json,
    routes: Option<&mut parity_core::RouteIndex>,
    namespaces: Option<&mut parity_core::NamespaceIndex>,
) -> Result<Snapshot, String> {
    report["status"] = json!("UNSUPPORTED");
    let folder = root.join(side);
    let expected = stage(tree, &folder).map_err(|e| format!("{side} staging: {e}"))?;
    let started = Instant::now();
    let log = folder.join("diagnostics");
    let stdout = fs::File::create(&log).map_err(|e| e.to_string())?;
    let stderr = stdout.try_clone().map_err(|e| e.to_string())?;
    report["status"] = json!("INCONCLUSIVE");
    let status = Command::new("/usr/bin/timeout")
        .args([
            "-k",
            "2",
            "60",
            "/usr/bin/prlimit",
            "--as=3221225472",
            "--cpu=45",
            "--fsize=8388608",
            "--core=0",
            "--",
        ])
        .arg(root.join("tsc"))
        .args(["--project", "config.json", "--pretty", "false"])
        .env_clear()
        .env("GOMAXPROCS", "2")
        .env("GOMEMLIMIT", "1GiB")
        .current_dir(&folder)
        .stdin(Stdio::null())
        .stdout(stdout)
        .stderr(stderr)
        .status()
        .map_err(|e| e.to_string())?;
    report["compiler_ms"][side] = json!(started.elapsed().as_secs_f64() * 1000.0);
    let messages = read(&log, 8 * 1024 * 1024).map_err(|e| e.to_string())?;
    if !status.success() || !messages.is_empty() {
        if matches!(status.code(), Some(124 | 137)) {
            report["status"] = json!("TIMEOUT");
        }
        return Err(format!(
            "{side} compiler {status}: {}",
            String::from_utf8_lossy(&messages[..messages.len().min(2048)])
        ));
    }
    let output = Snapshot::directory(
        folder
            .join("out")
            .to_str()
            .ok_or("invalid compiler output path")?,
    )?;
    if !output.files.keys().eq(expected.iter())
        || output
            .files
            .iter()
            .any(|(key, f)| key != &f.path || f.source.is_err())
    {
        return Err(format!(
            "{side} output manifest mismatch or emitted module over 64 KiB"
        ));
    }
    parity_core::index_runtime(
        output.files.values().map(|file| {
            let (_, text) = file.source.as_ref().expect("validated module manifest");
            (file.path.as_str(), text.as_str())
        }),
        routes,
        namespaces,
    )
    .map_err(|error| format!("{side}: {error}"))?;
    Ok(output)
}
