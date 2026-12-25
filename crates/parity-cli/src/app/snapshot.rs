use parity_core::{
    Application, Intrinsics, Language, ModuleSource, ProjectFile, ProjectGraph, sha256,
};
use std::{
    collections::BTreeMap,
    fs,
    io::{BufRead, BufReader, Read, Write},
    path::{Component, Path},
    process::{Command, Stdio},
};

const MAX_FILE: usize = 8 * 1024 * 1024;
const MAX_TREE: usize = 128 * 1024 * 1024;
const MAX_FILES: usize = 20_000;
type Result<T> = std::result::Result<T, String>;

#[derive(Clone)]
pub(crate) struct File {
    pub path: String,
    pub digest: String,
    pub source: Result<(Language, String)>,
    auxiliary: Option<String>,
    pub(crate) link_asset: bool,
}
impl File {
    pub(super) fn declaration_source(&self) -> Option<ModuleSource<'_>> {
        if let Ok(source) = self.source() {
            return Some(source);
        }
        let language = match self.path.rsplit_once('.')?.1 {
            "tsx" => Language::TypeScript,
            "jsx" => Language::JavaScript,
            _ => return None,
        };
        Some(ModuleSource {
            language,
            text: self.auxiliary.as_deref()?,
        })
    }

    pub fn source(&self) -> Result<ModuleSource<'_>> {
        self.source
            .as_ref()
            .map(|(language, text)| ModuleSource {
                language: *language,
                text,
            })
            .map_err(Clone::clone)
    }
}

#[derive(Default, Clone)]
pub(crate) struct Snapshot {
    pub(super) package: Option<String>,
    pub files: BTreeMap<String, File>,
    bytes: usize,
}

impl Snapshot {
    pub(crate) fn attach_packages(&mut self, extra: Self) -> Result<()> {
        if self.files.keys().any(|k| k.starts_with("__packages__/"))
            || self.bytes + extra.bytes > MAX_TREE
            || self.files.len() + extra.files.len() > MAX_FILES
        {
            return Err("workspace would collide or exceed snapshot limits".into());
        }
        self.bytes += extra.bytes;
        for (key, mut file) in extra.files {
            file.path = format!("__packages__/{}", file.path);
            self.files.insert(format!("__packages__/{key}"), file);
        }
        Ok(())
    }

    pub(crate) fn root_manifest(&self) -> Option<&str> {
        self.package.as_deref()
    }

    pub(crate) fn manifests(&self) -> Result<BTreeMap<String, &str>> {
        let mut result = BTreeMap::new();
        result.insert(
            String::new(),
            self.package
                .as_deref()
                .ok_or("expected root package.json")?,
        );
        for (key, file) in &self.files {
            if let Some(dir) = key
                .strip_suffix("/package.json")
                .filter(|p| p.starts_with("__packages__/"))
            {
                result.insert(
                    dir.to_owned(),
                    file.auxiliary
                        .as_deref()
                        .ok_or("expected UTF-8 workspace manifest up to 64 KiB")?,
                );
            }
        }
        if result.len() == 1 {
            return Err("no workspace manifests".into());
        }
        Ok(result)
    }

    pub(crate) fn config(&self) -> Result<Option<&str>> {
        self.files
            .get("tsconfig.json")
            .map(|file| {
                file.auxiliary
                    .as_deref()
                    .ok_or_else(|| "expected UTF-8 tsconfig.json up to 64 KiB".to_string())
            })
            .transpose()
    }

    pub fn project(&self, intrinsics: Intrinsics) -> Result<(Application<'_>, ProjectGraph)> {
        let config = self
            .files
            .get("tsconfig.json")
            .and_then(|f| f.auxiliary.as_deref())
            .ok_or("expected a UTF-8 tsconfig.json at the project root, at most 64 KiB")?;
        let sources = self
            .module_files()
            .filter(|(key, _)| matches!(key.rsplit_once('.'), Some((_, "js" | "mjs"))))
            .collect();
        Application::project(config, &sources, intrinsics)
    }

    pub(super) fn module_files(&self) -> impl Iterator<Item = (String, ProjectFile<'_>)> {
        self.files.iter().map(|(key, f)| {
            (
                key.clone(),
                ProjectFile {
                    path: &f.path,
                    text: f
                        .source
                        .as_ref()
                        .ok()
                        .map(|(_, t)| t.as_str())
                        .or(f.auxiliary.as_deref()),
                },
            )
        })
    }

    fn insert(&mut self, name: &str, data: Vec<u8>) -> Result<()> {
        self.bytes += data.len();
        if self.files.len() >= MAX_FILES || self.bytes > MAX_TREE || data.len() > MAX_FILE {
            return Err("snapshot exceeds 20,000 files, 128 MiB total or 8 MiB per file".into());
        }
        if name == "package.json" && data.len() <= 65536 {
            self.package = std::str::from_utf8(&data).ok().map(str::to_owned);
        }
        let digest = sha256(&data);
        let language = super::super::language(name);
        let path = Path::new(name);
        let ext = path.extension().and_then(std::ffi::OsStr::to_str);
        let key = match ext {
            Some("ts") if language.is_ok() => path.with_extension("js"),
            Some("mts") if language.is_ok() => path.with_extension("mjs"),
            Some("tsx" | "jsx") => path.with_extension("js"),
            _ => path.to_owned(),
        };
        let auxiliary = if (name == "tsconfig.json"
            || name.ends_with("/package.json")
            || matches!(ext, Some("tsx" | "jsx")))
            && data.len() <= 65536
        {
            std::str::from_utf8(&data).ok().map(str::to_owned)
        } else {
            None
        };
        let link_asset = match ext {
            Some("json") => serde_json::from_slice::<serde_json::Value>(&data).is_ok(),
            Some("txt" | "css") => true,
            _ => false,
        };
        let source = match ext {
            Some("tsx" | "jsx") => Err("JSX rendering and effects are unsupported".into()),
            Some("ts" | "mts" | "mjs" | "js") if data.len() <= 65536 => language.and_then(|lang| {
                String::from_utf8(data)
                    .map(|text| (lang, text))
                    .map_err(|_| "invalid UTF-8 source".into())
            }),
            Some("ts" | "mts" | "mjs" | "js") => Err("source exceeds 64 KiB budget".into()),
            _ => Err("non-module file outside the ESM model".into()),
        };
        let file = File {
            path: name.to_owned(),
            auxiliary,
            link_asset,
            digest,
            source,
        };
        if self
            .files
            .insert(key.to_str().ok_or("non-UTF-8 path")?.to_owned(), file)
            .is_some()
        {
            return Err(format!("ambiguous runtime module path for {name}"));
        }
        Ok(())
    }

    fn read(&mut self, root: &Path, name: &str, allow_deleted: bool) -> Result<()> {
        let mut path = root.to_owned();
        for component in Path::new(name).components() {
            let Component::Normal(part) = component else {
                return Err("non-relative snapshot path".into());
            };
            path.push(part);
            match path.symlink_metadata() {
                Ok(meta) if meta.is_symlink() => {
                    return Err(format!("symlink in snapshot at {name}"));
                }
                Err(e) if allow_deleted && e.kind() == std::io::ErrorKind::NotFound => {
                    return Ok(());
                }
                Err(e) => return Err(e.to_string()),
                _ => (),
            }
        }
        if !path.is_file() {
            return Err(format!("expected a regular file at {name}"));
        }
        let mut data = Vec::new();
        fs::File::open(&path)
            .map_err(|e| e.to_string())?
            .take((MAX_FILE + 1) as u64)
            .read_to_end(&mut data)
            .map_err(|e| e.to_string())?;
        self.insert(name, data)
    }

    pub fn directory(root: &str) -> Result<Self> {
        let root = Path::new(root);
        if !root.symlink_metadata().map_err(|e| e.to_string())?.is_dir() {
            return Err("expected application directory".into());
        }
        let mut pending = vec![root.to_owned()];
        let mut snapshot = Self::default();
        let mut remaining = 40_000usize;
        while let Some(folder) = pending.pop() {
            for entry in fs::read_dir(folder).map_err(|e| e.to_string())? {
                remaining = remaining
                    .checked_sub(1)
                    .ok_or("over 40,000 directory entries")?;
                let entry = entry.map_err(|e| e.to_string())?;
                let path = entry.path();
                if entry.file_type().map_err(|e| e.to_string())?.is_dir() {
                    if entry.file_name() == ".git" || entry.file_name() == "node_modules" {
                        return Err(
                            "use a dedicated source tree or check --against for a Git worktree"
                                .into(),
                        );
                    }
                    pending.push(path);
                } else {
                    let name = path
                        .strip_prefix(root)
                        .map_err(|e| e.to_string())?
                        .to_str()
                        .ok_or("non-UTF-8 path")?;
                    snapshot.read(root, name, false)?;
                }
            }
        }
        Ok(snapshot)
    }

    pub fn worktree(root: &str) -> Result<Self> {
        let mut tree = Self::default();
        let entries = git(
            root,
            &[
                "ls-files",
                "--cached",
                "--others",
                "--exclude-standard",
                "-z",
                "--",
                ".",
            ],
        )?;
        for name in entries.split_terminator('\0') {
            tree.read(Path::new(root), name, true)?;
        }
        Ok(tree)
    }

    pub(super) fn commit(root: &str, rev: &str) -> Result<String> {
        if rev.is_empty() || rev.starts_with('-') {
            return Err("expected a Git revision".into());
        }
        let id = git(
            root,
            &[
                "rev-parse",
                "--verify",
                "--end-of-options",
                &format!("{rev}^{{commit}}"),
            ],
        )?
        .trim()
        .to_owned();
        if !matches!(id.len(), 40 | 64) || !id.bytes().all(|c| c.is_ascii_hexdigit()) {
            return Err("invalid commit id".into());
        }
        Ok(id)
    }

    pub(super) fn revision(root: &str, id: &str) -> Result<Self> {
        let manifest = git(root, &["ls-tree", "-rlz", id, "--", "."])?;
        let mut child = command(root)
            .args(["cat-file", "--batch"])
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .spawn()
            .map_err(|e| e.to_string())?;
        let result = read_blobs(
            &manifest,
            child.stdin.take().ok_or("missing Git input")?,
            child.stdout.take().ok_or("missing Git output")?,
        );
        if result.is_err() {
            let _ = child.kill();
        }
        let status = child.wait().map_err(|e| e.to_string())?;
        let snapshot = result?;
        if !status.success() {
            return Err("Git blob reader failed".into());
        }
        Ok(snapshot)
    }
}

fn command(root: &str) -> Command {
    let mut cmd = Command::new("timeout");
    cmd.args(["60", "git", "--no-replace-objects", "-C", root]);
    cmd.env("GIT_NO_LAZY_FETCH", "1")
        .env("GIT_TERMINAL_PROMPT", "0");
    cmd
}

fn git(root: &str, args: &[&str]) -> Result<String> {
    let output = command(root)
        .args(args)
        .output()
        .map_err(|e| e.to_string())?;
    if !output.status.success() || output.stdout.len() > 16 * 1024 * 1024 {
        return Err(format!(
            "Git {} failed or exceeded the inventory budget",
            args[0]
        ));
    }
    String::from_utf8(output.stdout).map_err(|_| "non-UTF-8 Git output".into())
}

fn read_blobs(manifest: &str, mut input: impl Write, output: impl Read) -> Result<Snapshot> {
    let mut reader = BufReader::new(output);
    let mut tree = Snapshot::default();
    for row in manifest.split_terminator('\0') {
        let (header, name) = row.split_once('\t').ok_or("invalid Git tree")?;
        let fields: Vec<_> = header.split_ascii_whitespace().collect();
        let ["100644" | "100755", "blob", oid, size] = fields.as_slice() else {
            return Err(format!("non-file in Git snapshot at {name}"));
        };
        let size = size.parse::<usize>().map_err(|e| e.to_string())?;
        if size > MAX_FILE {
            return Err(format!("file over 8 MiB at {name}"));
        }
        writeln!(input, "{oid}").map_err(|e| e.to_string())?;
        let mut line = String::new();
        reader.read_line(&mut line).map_err(|e| e.to_string())?;
        if line != format!("{oid} blob {size}\n") {
            return Err("unexpected Git blob header".into());
        }
        let mut data = vec![0; size + 1];
        reader.read_exact(&mut data).map_err(|e| e.to_string())?;
        if data.pop() != Some(b'\n') {
            return Err("truncated Git blob".into());
        }
        tree.insert(name, data)?;
    }
    Ok(tree)
}
