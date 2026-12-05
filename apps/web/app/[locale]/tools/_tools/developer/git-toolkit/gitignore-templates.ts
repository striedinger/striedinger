export const gitignoreTemplateIds = [
  "node",
  "python",
  "go",
  "rust",
  "java",
  "nextjs",
  "react",
  "vite",
  "swift",
  "android",
  "unity",
  "terraform",
  "docker",
  "macos",
  "windows",
  "linux",
  "vscode",
  "jetbrains",
  "vim",
] as const;

export type GitignoreTemplateId = (typeof gitignoreTemplateIds)[number];

interface GitignoreTemplate {
  label: string;
  lines: readonly string[];
}

export const gitignoreTemplates: Readonly<Record<GitignoreTemplateId, GitignoreTemplate>> = {
  node: {
    label: "Node",
    lines: [
      "node_modules/",
      "npm-debug.log*",
      "yarn-debug.log*",
      "yarn-error.log*",
      "pnpm-debug.log*",
      ".pnpm-store/",
      ".npm/",
      ".yarn/cache/",
      "coverage/",
      "dist/",
      "build/",
      ".cache/",
      ".env",
      ".env.*",
      "!.env.example",
      "*.tsbuildinfo",
      ".eslintcache",
      ".turbo/",
    ],
  },
  python: {
    label: "Python",
    lines: [
      "__pycache__/",
      "*.py[cod]",
      "*.so",
      ".venv/",
      "venv/",
      "env/",
      "build/",
      "dist/",
      "*.egg-info/",
      ".eggs/",
      ".pytest_cache/",
      ".mypy_cache/",
      ".ruff_cache/",
      ".tox/",
      ".coverage",
      "htmlcov/",
      ".ipynb_checkpoints/",
      ".env",
    ],
  },
  go: {
    label: "Go",
    lines: [
      "*.exe",
      "*.exe~",
      "*.dll",
      "*.so",
      "*.dylib",
      "*.test",
      "*.out",
      "coverage.*",
      "go.work.sum",
      "vendor/",
      "bin/",
    ],
  },
  rust: {
    label: "Rust",
    lines: ["target/", "**/*.rs.bk", "*.pdb", "debug/"],
  },
  java: {
    label: "Java",
    lines: [
      "*.class",
      "*.jar",
      "*.war",
      "*.ear",
      "*.log",
      "hs_err_pid*",
      "target/",
      "build/",
      ".gradle/",
      "!gradle/wrapper/gradle-wrapper.jar",
      "out/",
    ],
  },
  nextjs: {
    label: "Next.js",
    lines: [".next/", "out/", "next-env.d.ts", ".vercel/", "*.tsbuildinfo", ".env*.local"],
  },
  react: {
    label: "React",
    lines: [
      "node_modules/",
      "build/",
      "coverage/",
      ".env.local",
      ".env.development.local",
      ".env.test.local",
      ".env.production.local",
    ],
  },
  vite: {
    label: "Vite",
    lines: [
      "node_modules/",
      "dist/",
      "dist-ssr/",
      "*.local",
      ".vite/",
      "vite.config.*.timestamp-*",
    ],
  },
  swift: {
    label: "Swift / Xcode",
    lines: [
      "xcuserdata/",
      "*.xcuserstate",
      "*.xcscmblueprint",
      "DerivedData/",
      "build/",
      ".build/",
      ".swiftpm/",
      "Packages/",
      "Pods/",
      "Carthage/Build/",
      "*.ipa",
      "*.dSYM.zip",
      "*.dSYM",
      "fastlane/report.xml",
      "fastlane/screenshots/",
    ],
  },
  android: {
    label: "Android",
    lines: [
      "*.apk",
      "*.aab",
      "*.ap_",
      "*.dex",
      ".gradle/",
      "build/",
      "local.properties",
      "captures/",
      ".externalNativeBuild/",
      ".cxx/",
      "*.jks",
      "*.keystore",
      "google-services.json",
    ],
  },
  unity: {
    label: "Unity",
    lines: [
      "/[Ll]ibrary/",
      "/[Tt]emp/",
      "/[Oo]bj/",
      "/[Bb]uild/",
      "/[Bb]uilds/",
      "/[Ll]ogs/",
      "/[Uu]ser[Ss]ettings/",
      "/[Mm]emoryCaptures/",
      "*.csproj",
      "*.sln",
      "*.unityproj",
      "*.pidb",
      "*.booproj",
      "*.apk",
      "*.unitypackage",
      "crashlytics-build.properties",
    ],
  },
  terraform: {
    label: "Terraform",
    lines: [
      ".terraform/",
      "*.tfstate",
      "*.tfstate.*",
      "crash.log",
      "crash.*.log",
      "*.tfvars",
      "*.tfvars.json",
      "override.tf",
      "override.tf.json",
      "*_override.tf",
      "*_override.tf.json",
      ".terraformrc",
      "terraform.rc",
    ],
  },
  docker: {
    label: "Docker",
    lines: [".docker/", "docker-compose.override.yml", "*.env", ".dockerignore.local"],
  },
  macos: {
    label: "macOS",
    lines: [
      ".DS_Store",
      ".AppleDouble",
      ".LSOverride",
      "._*",
      ".Spotlight-V100",
      ".Trashes",
      ".fseventsd",
      ".DocumentRevisions-V100",
      ".TemporaryItems",
    ],
  },
  windows: {
    label: "Windows",
    lines: [
      "Thumbs.db",
      "Thumbs.db:encryptable",
      "ehthumbs.db",
      "Desktop.ini",
      "$RECYCLE.BIN/",
      "*.lnk",
      "*.stackdump",
    ],
  },
  linux: {
    label: "Linux",
    lines: ["*~", ".fuse_hidden*", ".directory", ".Trash-*", ".nfs*"],
  },
  vscode: {
    label: "VS Code",
    lines: [
      ".vscode/*",
      "!.vscode/settings.json",
      "!.vscode/tasks.json",
      "!.vscode/launch.json",
      "!.vscode/extensions.json",
      "*.code-workspace",
      ".history/",
    ],
  },
  jetbrains: {
    label: "JetBrains",
    lines: [".idea/", "*.iml", "*.ipr", "*.iws", "out/", ".fleet/"],
  },
  vim: {
    label: "Vim",
    lines: [
      "[._]*.s[a-v][a-z]",
      "[._]*.sw[a-p]",
      "[._]s[a-rt-v][a-z]",
      "[._]ss[a-gi-z]",
      "[._]sw[a-p]",
      "Session.vim",
      "Sessionx.vim",
      ".netrwhist",
      "tags",
      "[._]*.un~",
    ],
  },
};

/**
 * Joins the chosen templates and custom lines into one `.gitignore`, keeping only the first
 * occurrence of each pattern and dropping sections that end up empty.
 */
export function buildGitignore(templateIds: readonly GitignoreTemplateId[], customLines: string) {
  const seen = new Set<string>();
  const sections: string[] = [];
  const custom = customLines.split("\n").map(function trimLine(line) {
    return line.trim();
  });
  const groups: [string, readonly string[]][] = [
    ...templateIds.map(function toGroup(id): [string, readonly string[]] {
      return [gitignoreTemplates[id].label, gitignoreTemplates[id].lines];
    }),
    ["Custom", custom],
  ];
  for (const [label, lines] of groups) {
    const unique = lines.filter(function isNew(line) {
      if (!line || line.startsWith("#") || seen.has(line)) return false;
      seen.add(line);
      return true;
    });
    if (unique.length > 0) sections.push(`# ${label}\n${unique.join("\n")}`);
  }
  return sections.length > 0 ? `${sections.join("\n\n")}\n` : "";
}
