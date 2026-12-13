import argparse
from pathlib import Path
import json
import shutil
import subprocess
import sys
import tempfile


repo = Path(__file__).resolve().parents[3]
web = repo / "apps/web"


def snapshot(directory):
    source = directory / "source"
    source.mkdir()
    names = subprocess.check_output(["git", "ls-files", "-z", "--", "."], cwd=web)
    files = []
    for name in names.split(b"\0"):
        if not name:
            continue
        relative = Path(name.decode())
        original = web / relative
        if not original.is_file() or original.resolve() != original:
            raise ValueError(f"Expected regular tracked file at {original}")
        target = source / relative
        target.parent.mkdir(exist_ok=True, parents=True)
        shutil.copyfile(original, target)
        if relative.suffix in {".ts", ".tsx", ".js", ".jsx", ".mjs", ".mts"} and not name.endswith((b".d.ts", b".d.mts")):
            files.append(str(target))
    return files


def emit(directory, files):
    project = directory / "tsconfig.json"
    options = {"target": "ESNext", "module": "ESNext", "jsx": "react-jsx", "allowJs": True,
               "noCheck": True, "noResolve": True, "types": [], "rootDir": "source", "outDir": "output"}
    project.write_text(json.dumps({"files": files, "compilerOptions": options}))
    subprocess.run(["pnpm", "exec", "tsc", "--project", project], cwd=repo,
                   stdout=sys.stderr, check=True, timeout=300)


def caption_toggle(source, output):
    relative = Path("app/[locale]/tools/_tools/social/caption-formatter/caption-preview.tsx")
    text = (source / relative).read_text()
    if any(text.count(marker) != 1 for marker in ("  return (", "{firstComment ? (")):
        raise ValueError("Expected one preview and comment")
    hooks = """  const [visible, setVisible] = useState(false);
  const label = useMemo(() => visible ? "Hide" : "Show", [visible]);
  const showComment = visible && firstComment;
  return ("""
    button = """<button type="button" onClick={() => setVisible(v => !v)}>{label}</button>
      {showComment ? ("""
    original = 'import {useState, useMemo} from "react";\n' + text.replace("  return (", hooks).replace("{firstComment ? (", button)
    (source / relative).write_text(original)
    shutil.copytree(source, output)
    (output / relative).write_text(original.replace("setVisible(v => !v)", "setVisible(true)"))


def selector_changes(source, output, regression):
    shutil.copytree(source, output)
    edits = [
        ("lib/values.ts", 'typeof value === "string" && value.length > 0',
         'typeof value === "string" && value !== ""'),
        ("lib/mta/live-arrivals.ts", 'return route === "GS" || route === "FS" || route === "H" ? "S" : route;',
         ('' if regression else 'if (route === "H") return "S";\n  ') +
         'return route === "FS" || route === "GS" ? "S" : route;'),
    ]
    for path, before, after in edits:
        target = output / path
        text = target.read_bytes()
        if text.count(before.encode()) != 1:
            raise ValueError(f"Expected one selector in {path}")
        target.write_bytes(text.replace(before.encode(), after.encode()))


def jsx_change(source, output, regression):
    selector_changes(source, output, False)
    button = output / "app/[locale]/podcasts/episode-play-button.tsx"
    text = button.read_bytes()
    guard = b"{isCurrent && isPlaying ? ("
    if text.count(guard) != 1:
        raise ValueError("Expected one playback icon condition")
    replacement = b"{isPlaying || isCurrent ? (" if regression else b"{isPlaying && isCurrent ? ("
    button.write_bytes(text.replace(guard, replacement))


def nested_changes(source, output, regression):
    jsx_change(source, output, False)
    edits = [
        ("components/ios/ios-app-switcher-tool-list.tsx", "href === currentHref",
         "currentHref !== href" if regression else "currentHref === href", 1),
        ("components/ios/ios-alert-dialog.tsx", "action === preferredAction", "preferredAction === action", 2),
        ("app/[locale]/podcasts/podcast-chart-row.tsx", "rank === undefined", "undefined === rank", 1),
    ]
    for path, before, after, count in edits:
        target = output / path
        text = target.read_bytes()
        if text.count(before.encode()) != count:
            raise ValueError(f"Expected {count} conditions in {path}")
        target.write_bytes(text.replace(before.encode(), after.encode()))


def effect_changes(source, output, regression):
    nested_changes(source, output, False)
    edits = [
        ("app/[locale]/image/optimizer-file-row.tsx", '{item.status === "done" ?',
         '{"queued" === item.status ?' if regression else '{"done" === item.status ?', 2),
        ("app/[locale]/podcasts/now-playing-sheet.tsx", "{player.isPlaying ?",
         "{player.isPlaying ?? false ?", 2),
        ("app/[locale]/mta/mta-location-controls.tsx", "{hasText(message) ?",
         "{hasText(message) && true ?", 1),
    ]
    for path, before, after, count in edits:
        target = output / path
        text = target.read_bytes()
        if text.count(before.encode()) != count:
            raise ValueError(f"Expected {count} conditions in {path}")
        target.write_bytes(text.replace(before.encode(), after.encode()))


def import_changes(source, output, regression):
    effect_changes(source, output, False)
    target = output / "app/[locale]/podcasts/podcast-stack-placeholder.tsx"
    text = target.read_bytes()
    test = b"aria-busy={hasText(message) ?"
    if text.count(test) != 1:
        raise ValueError("Expected one podcast loading state")
    guard = b'typeof message === "string"' if regression else b'typeof message === "string" && message !== ""'
    target.write_bytes(text.replace(test, b"aria-busy={" + guard + b" ?"))


def order_changes(source, output, regression):
    import_changes(source, output, False)
    edits = [
        ("image/optimizer-file-list.tsx", "completed.length > 1", "0 < completed.length" if regression else "1 < completed.length"),
        ("mta/train-icon.tsx", "route.length > 1", "1 < route.length"),
        ("podcasts/podcasts-home-screen.tsx", "popular.length > 0", "0 < popular.length"),
    ]
    replace_tests(output, edits)


def path_changes(source, output, regression):
    order_changes(source, output, False)
    popular = "!(popular.length > 0)" if regression else "popular.length > 0"
    replace_tests(output, [
        ("image/optimizer-file-row.tsx", 'onDescribe && item.status === "done"', '!(!onDescribe || !(item.status === "done"))'),
        ("chat/message-list.tsx", "canTranslate && !message.isOwn", "!(!canTranslate || message.isOwn)"),
        ("podcasts/podcasts-listening-shelves.tsx", "isNewListener && popular.length > 0", f"(isNewListener ? {popular} : false)"),
    ])


def threshold_changes(source, output, regression):
    path_changes(source, output, False)
    tests = [
        ("calculators/loan-calculator/amortization-section.tsx", "rows.length > maxRenderedPayments"),
        ("calculators/price-calculator/unit-price-panel.tsx", "products.length > minProducts"),
        ("data/json-schema/json-schema-tool.tsx", "result.errors.length > maximumShownErrors"),
        ("developer/dev-reference/mime-type-section.tsx", "matches.length > maximumShownTypes"),
        ("files/batch-rename/batch-rename.tsx", "files.length > rowLimit"),
        ("files/zip-tool/zip-creator.tsx", "files.length > rowLimit"),
        ("images/gif-frames/gif-frame-extractor.tsx", "frameCount > maxTiles"),
        ("pdf/pdf-inspector/inspector-pages-section.tsx", "pages.length > maximumTableRows"),
        ("text/markdown-toolkit/markdown-links-panel.tsx", "entries.length > maximumListedLinks"),
        ("text/text-redactor/text-redactor.tsx", "matches.length > maximumReviewedMatches"),
        ("text/whitespace-visualizer/whitespace-visualizer.tsx", "invisibleCharacters.length > maximumListedCharacters"),
    ]
    edits = []
    for path, test in tests:
        broken = regression and path == "files/batch-rename/batch-rename.tsx"
        replacement = test.replace(" > ", " >= ") if broken else f"({test}) === true"
        edits.append(("tools/_tools/" + path, test, replacement))
    replace_tests(output, edits)


def replace_tests(output, edits):
    for path, before, after in edits:
        target = output / "app/[locale]" / path
        text = target.read_bytes()
        if text.count(before.encode()) != 1:
            raise ValueError(f"Expected one comparison in {path}")
        target.write_bytes(text.replace(before.encode(), after.encode()))


def guard_changes(source, output, files):
    script = Path(__file__).with_name("guard-edits.js.fixture").read_text()
    paths = [file for file in files if file.endswith(".tsx")]
    edits = json.loads(subprocess.check_output(["node", "-e", script], cwd=repo,
                                              input=json.dumps(paths).encode(), timeout=90))
    shutil.copytree(source, output)
    for file, ranges in edits.items():
        target = output / Path(file).relative_to(source)
        text = target.read_bytes()
        limit = len(text)
        for start, end in reversed(ranges):
            if not 0 <= start < end <= limit:
                raise ValueError(f"Invalid or overlapping expression range in {file}")
            text = text[:start] + b"!!(" + text[start:end] + b")" + text[end:]
            limit = start
        target.write_bytes(text)
    print(f"Scanned {len(paths)} TSX files, edited {sum(map(len, edits.values()))} tests in {len(edits)} files",
          file=sys.stderr)


def main():
    parser = argparse.ArgumentParser(description='Compare the tracked web sources with an isolated TypeScript ESNext emission.')
    selection = parser.add_mutually_exclusive_group()
    selection.add_argument("--jsx-thresholds", action="store_true", help="rewrite eleven module constant comparisons alongside short-circuit decisions")
    selection.add_argument("--jsx-thresholds-regression", action="store_true", help="show the partial list notice at exactly 500 files in the batch renamer")
    selection.add_argument("--jsx-paths", action="store_true", help="rewrite short-circuit guards for translation, image descriptions and podcast recommendations")
    selection.add_argument("--jsx-paths-regression", action="store_true", help="invert the popular podcast list check for new listeners")
    selection.add_argument("--jsx-order", action="store_true", help="swap operands of three JSX length tests alongside the imported predicates")
    selection.add_argument("--jsx-order-regression", action="store_true", help="allow bulk download with only one completed image")
    selection.add_argument("--jsx-imports", action="store_true", help="inline an imported podcast loading predicate alongside the effect edits")
    selection.add_argument("--jsx-imports-regression", action="store_true", help="treat empty podcast messages as present")
    selection.add_argument("--jsx-effects", action="store_true", help="check selectors, callbacks and preserved operations")
    selection.add_argument("--jsx-effects-regression", action="store_true", help="confuse completed and queued image optimizations")
    selection.add_argument("--jsx-nested", action="store_true", help="check selectors, playback, chart rank and nested link and dialog decisions")
    selection.add_argument("--jsx-nested-regression", action="store_true", help="invert the app switcher current link condition")
    selection.add_argument("--jsx-guards", action="store_true", help="wrap every direct JSX ternary test in double negation")
    selection.add_argument("--jsx-change", action="store_true", help="check both selectors and the episode playback icon condition")
    selection.add_argument("--jsx-change-regression", action="store_true", help="break the playback icon condition")
    selection.add_argument("--change-rewrite", action="store_true", help="check two selector replacements with all other web source fixed")
    selection.add_argument("--change-regression", action="store_true", help="remove a route from the selector replacement")
    selection.add_argument("--project", action="store_true", help="resolve both trees with the web project configuration")
    selection.add_argument("--health-regression", action="store_true", help="compare against a temporary one-line mutation")
    selection.add_argument("--clock-regression", action="store_true", help="change a private helper inside a React component")
    selection.add_argument("--jsx-regression", action="store_true", help="add a fallback to the caption preview")
    selection.add_argument("--state-regression", action="store_true", help="add a temporary caption toggle and break its second click")
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as tmp:
        directory = Path(tmp)
        source = directory / "source"
        output = directory / "output"
        files = snapshot(directory)
        cli = repo / "target/release/parity"
        if args.jsx_thresholds or args.jsx_thresholds_regression:
            threshold_changes(source, output, args.jsx_thresholds_regression)
            return subprocess.run([cli, "changes", source, output], cwd=repo, timeout=360).returncode
        if args.jsx_paths or args.jsx_paths_regression:
            path_changes(source, output, args.jsx_paths_regression)
            return subprocess.run([cli, "changes", source, output], cwd=repo, timeout=360).returncode
        if args.jsx_order or args.jsx_order_regression:
            order_changes(source, output, args.jsx_order_regression)
            return subprocess.run([cli, "changes", source, output], cwd=repo, timeout=360).returncode
        if args.jsx_imports or args.jsx_imports_regression:
            import_changes(source, output, args.jsx_imports_regression)
            return subprocess.run([cli, "changes", source, output], cwd=repo, timeout=360).returncode
        if args.jsx_effects or args.jsx_effects_regression:
            effect_changes(source, output, args.jsx_effects_regression)
            return subprocess.run([cli, "changes", source, output], cwd=repo, timeout=360).returncode
        if args.jsx_nested or args.jsx_nested_regression:
            nested_changes(source, output, args.jsx_nested_regression)
            return subprocess.run([cli, "changes", source, output], cwd=repo, timeout=360).returncode
        if args.jsx_guards:
            guard_changes(source, output, files)
            return subprocess.run([cli, "changes", source, output], cwd=repo, timeout=360).returncode
        if args.jsx_change or args.jsx_change_regression:
            jsx_change(source, output, args.jsx_change_regression)
            return subprocess.run([cli, "changes", source, output], cwd=repo, timeout=360).returncode
        if args.change_rewrite or args.change_regression:
            selector_changes(source, output, args.change_regression)
            return subprocess.run([cli, "changes", source, output], cwd=repo, timeout=360).returncode
        if args.state_regression:
            caption_toggle(source, output)
        elif args.jsx_regression:
            shutil.copytree(source, output)
            caption = output / "app/[locale]/tools/_tools/social/caption-formatter/caption-preview.tsx"
            original = caption.read_text()
            if original.count(") : null}") != 1:
                raise ValueError("Expected one conditional comment")
            caption.write_text(original.replace(") : null}", ') : firstComment === "" ? "No comments" : null}'))
        elif args.clock_regression:
            shutil.copytree(source, output)
            clock = output / "app/[locale]/tools/_tools/utilities/world-clock/zone-converter.tsx"
            original = clock.read_text()
            condition = "hour >= 9 && hour < 18"
            if original.count(condition) != 1:
                raise ValueError("Expected one working-hour predicate")
            clock.write_text(original.replace(condition, "hour >= 9 && hour <= 18"))
        elif args.health_regression:
            shutil.copytree(source, output)
            health = output / "app/[locale]/tools/_tools/calculators/health-calculator/health.ts"
            original = health.read_text()
            declaration = "kilocaloriesPerKilogram = 7700"
            if original.count(declaration) != 1:
                raise ValueError("Expected one health conversion constant")
            health.write_text(original.replace(declaration, "kilocaloriesPerKilogram = 7000"))
        else:
            emit(directory, files)
            if args.project:
                shutil.copyfile(source / "tsconfig.json", output / "tsconfig.json")
        command = "project" if any(vars(args).values()) else "app"
        return subprocess.run([cli, command, source, output, "--assume-immutable-records",
                               "--assume-numeric-intrinsics"], cwd=repo, timeout=360).returncode


if __name__ == "__main__":
    sys.exit(main())
