import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

const nativeFiles = new Set([
  "Cargo.toml",
  "Cargo.lock",
  "rust-toolchain.toml",
  "rustfmt.toml",
  "clippy.toml",
  ".clippy.toml",
]);

function affectsWeb(paths: readonly string[]) {
  return paths.some(function affectsWebPath(path) {
    return !(
      path.startsWith("crates/") ||
      path.startsWith("apps/murmur/") ||
      path.startsWith("apps/pkmn-oracle/") ||
      path.startsWith("apps/gridlock/") ||
      path.startsWith(".github/") ||
      nativeFiles.has(path) ||
      path === "README.md" ||
      path === "AGENTS.md"
    );
  });
}

const webCheckFiles = new Set([".github/workflows/ci.yml", ".github/scripts/submit-indexnow.mjs"]);

export function affectsWebChecks(paths: readonly string[]) {
  return (
    affectsWeb(paths) ||
    paths.some(function isWebCheckFile(path) {
      return (
        webCheckFiles.has(path) ||
        path.startsWith("apps/pkmn-oracle/") ||
        path.startsWith("apps/gridlock/")
      );
    })
  );
}

function git(args: readonly string[], cwd: string) {
  const result = spawnSync("git", args, {
    cwd,
    encoding: "utf8",
    timeout: 10_000,
    maxBuffer: 4 * 1024 * 1024,
  });
  return result.status === 0 ? result.stdout : null;
}

function validSha(sha: string) {
  return /^[\da-f]{40}(?:[\da-f]{24})?$/iu.test(sha);
}

function buildDecision({
  cwd = process.cwd(),
  environment = process.env,
}: Readonly<{
  readonly cwd?: string;
  readonly environment?: Readonly<Record<string, string | undefined>>;
}> = {}) {
  if (environment["FORCE_WEB_BUILD"] === "1") {
    return { build: true, reason: "FORCE_WEB_BUILD requests a deployment." };
  }
  const previous = environment["VERCEL_GIT_PREVIOUS_SHA"];
  if (previous === undefined || previous === "") {
    const status = previous === undefined ? "unset" : "empty";
    return {
      build: true,
      reason: `Previous deployment SHA is ${status}. Building conservatively.`,
    };
  }
  if (!validSha(previous)) return { build: true, reason: "Invalid previous deployment SHA." };
  if (
    git(["cat-file", "-e", `${previous}^{commit}`], cwd) === null &&
    git(["fetch", "--no-tags", "--depth=1", "origin", previous], cwd) === null
  ) {
    return {
      build: true,
      reason: "Previous deployment commit unavailable. Targeted fetch failed.",
    };
  }
  const diff = git(
    ["diff", "--no-relative", "--no-renames", "--name-only", "-z", previous, "HEAD", "--"],
    cwd,
  );
  if (diff === null) return { build: true, reason: "Cannot inspect Git changes." };
  const paths = diff.split("\0").filter(Boolean);
  const build = affectsWeb(paths);
  return {
    build,
    reason: build
      ? "Web or shared build inputs changed."
      : "Only native code, CI, or repository documentation changed.",
  };
}

if (
  process.argv[1] !== undefined &&
  process.argv[1] !== "" &&
  resolve(process.argv[1]) === import.meta.filename
) {
  const decision = buildDecision();
  process.stdout.write(decision.reason + "\n");
  process.exitCode = decision.build ? 1 : 0;
}
