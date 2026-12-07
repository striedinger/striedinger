import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

import { affectsWeb, affectsWebChecks, buildDecision } from "./ignore-build.mjs";

const directories: string[] = [];

afterEach(function cleanRepositories() {
  for (const directory of directories.splice(0))
    rmSync(directory, { recursive: true, force: true });
});

function repository() {
  const cwd = mkdtempSync(join(tmpdir(), "web-build-gate-"));
  directories.push(cwd);
  function git(...args: string[]) {
    return execFileSync("git", args, {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  }
  function commit(path: string, content = path) {
    mkdirSync(dirname(join(cwd, path)), { recursive: true });
    writeFileSync(join(cwd, path), content);
    git("add", "--all");
    git("commit", "-qm", "Fixture change");
    return git("rev-parse", "HEAD");
  }
  git("init", "-b", "main");
  git("config", "user.name", "Build gate test");
  git("config", "user.email", "test@example.invalid");
  const base = commit("apps/web/page.tsx");
  git("update-ref", "refs/remotes/origin/main", base);
  git("switch", "-c", "feature");
  return { cwd, git, commit, base };
}

function gateExit(
  cwd: string,
  previous?: string,
  target = "production",
  path = process.env["PATH"],
) {
  const script = fileURLToPath(new URL("./ignore-build.mjs", import.meta.url));
  return spawnSync(process.execPath, [script], {
    cwd: join(cwd, "apps/web"),
    env: { NODE_ENV: "test", PATH: path, VERCEL_ENV: target, VERCEL_GIT_PREVIOUS_SHA: previous },
  }).status;
}

describe("Vercel web build gate", function () {
  it("skips native-only changes since the last successful deployment", function () {
    const repo = repository();
    repo.commit("crates/pkmn/src/lib.rs");
    repo.commit("Cargo.lock");
    expect(
      buildDecision({ cwd: repo.cwd, environment: { VERCEL_GIT_PREVIOUS_SHA: repo.base } }).build,
    ).toBe(false);
  });

  it("builds a preview that reverted a previously deployed web change", function () {
    const repo = repository();
    const previous = repo.commit("apps/web/page.tsx", "Previously deployed content");
    repo.commit("apps/web/page.tsx", "apps/web/page.tsx");
    repo.commit("crates/pkmn/src/lib.rs");
    for (const baseline of [undefined, "", previous, "a".repeat(40)]) {
      expect(gateExit(repo.cwd, baseline, "preview")).toBe(1);
    }
  });

  it("compares directly with a deployment from before a preview branch rewrite", function () {
    const repo = repository();
    const previous = repo.commit("apps/web/page.tsx", "Deployed preview");
    repo.git("switch", "-c", "rewritten-preview", repo.base);
    repo.commit("Cargo.lock");
    expect(gateExit(repo.cwd, previous, "preview")).toBe(1);
    expect(gateExit(repo.cwd, undefined, "preview")).toBe(1);
  });

  it("builds when earlier commits changed web code even if the final commit is native-only", function () {
    const repo = repository();
    repo.commit("apps/web/page.tsx", "New web content");
    repo.commit("crates/pkmn/src/lib.rs");
    expect(
      buildDecision({ cwd: repo.cwd, environment: { VERCEL_GIT_PREVIOUS_SHA: repo.base } }).build,
    ).toBe(true);
    expect(buildDecision({ cwd: repo.cwd, environment: { VERCEL_ENV: "preview" } }).build).toBe(
      true,
    );
  });

  it("builds for shared dependencies, lockfiles, build configuration, and unknown inputs", function () {
    for (const path of [
      "packages/ui/src/button.tsx",
      "packages/i18n/src/en.ts",
      "pnpm-lock.yaml",
      "package.json",
      "turbo.json",
      ".node-version",
      "future-config.json",
    ]) {
      expect(affectsWeb([path])).toBe(true);
    }
  });

  it("treats a file moved out of web as a web deletion", function () {
    const repo = repository();
    mkdirSync(join(repo.cwd, "crates"));
    renameSync(join(repo.cwd, "apps/web/page.tsx"), join(repo.cwd, "crates/moved-file.txt"));
    repo.git("add", "--all");
    repo.git("commit", "-qm", "Move source out of web");
    expect(
      buildDecision({ cwd: repo.cwd, environment: { VERCEL_GIT_PREVIOUS_SHA: repo.base } }).build,
    ).toBe(true);
  });

  it("builds conservatively when history is unavailable or a production baseline is missing", function () {
    const repo = repository();
    repo.git("update-ref", "-d", "refs/remotes/origin/main");
    expect(buildDecision({ cwd: repo.cwd, environment: { VERCEL_ENV: "preview" } }).build).toBe(
      true,
    );
    expect(buildDecision({ cwd: repo.cwd, environment: { VERCEL_ENV: "production" } }).build).toBe(
      true,
    );
    expect(
      buildDecision({ cwd: repo.cwd, environment: { VERCEL_GIT_PREVIOUS_SHA: "invalid" } }).build,
    ).toBe(true);
  });

  it("honors forced rebuilds even when the deployed code is unchanged", function () {
    const repo = repository();
    expect(
      buildDecision({ cwd: repo.cwd, environment: { VERCEL_GIT_PREVIOUS_SHA: repo.base } }).build,
    ).toBe(false);
    expect(
      buildDecision({
        cwd: repo.cwd,
        environment: { VERCEL_GIT_PREVIOUS_SHA: repo.base, FORCE_WEB_BUILD: "1" },
      }).build,
    ).toBe(true);
  });

  it("uses the complete production deployment range from the web directory", function () {
    const repo = repository();
    repo.commit("crates/murmur-core/tests/real_models.rs");
    expect(gateExit(repo.cwd, repo.base)).toBe(0);
    for (const path of ["apps/web/page.tsx", "packages/ui/src/button.tsx", "pnpm-lock.yaml"]) {
      const previous = repo.git("rev-parse", "HEAD");
      repo.commit(path, "Changed input");
      repo.commit("Cargo.lock", path);
      expect(gateExit(repo.cwd, previous)).toBe(1);
      expect(gateExit(repo.cwd, undefined)).toBe(1);
    }
  });

  it("fetches the exact deployed tree in a shallow checkout and builds on Git failure", function () {
    const repo = repository();
    repo.commit("crates/murmur-core/tests/real_models.rs");
    const shallow = mkdtempSync(join(tmpdir(), "web-build-shallow-"));
    directories.push(shallow);
    repo.git("clone", "--depth=1", `file://${repo.cwd}`, shallow);
    expect(gateExit(shallow, "a".repeat(40))).toBe(1);
    expect(gateExit(shallow, repo.base)).toBe(0);
    expect(gateExit(shallow, repo.base, "production", "")).toBe(1);
  });
});

describe("CI web check gate", function () {
  it("skips native-only and other workflow changes", function () {
    expect(
      affectsWebChecks([
        "crates/pkmn/src/lib.rs",
        "Cargo.lock",
        "rust-toolchain.toml",
        "apps/murmur/README.md",
        ".github/workflows/murmur.yml",
      ]),
    ).toBe(false);
  });

  it("checks the Showdown oracle's TypeScript without deploying the site for it", function () {
    expect(affectsWeb(["apps/pkmn-oracle/src/generate.ts"])).toBe(false);
    expect(affectsWebChecks(["apps/pkmn-oracle/src/generate.ts"])).toBe(true);
  });

  it("runs for web changes and for changes to the gate itself", function () {
    for (const path of [
      "apps/web/app/page.tsx",
      "pnpm-lock.yaml",
      ".github/workflows/ci.yml",
      "apps/web/scripts/ci-web-checks.mjs",
    ]) {
      expect(affectsWebChecks([path])).toBe(true);
    }
  });
});
