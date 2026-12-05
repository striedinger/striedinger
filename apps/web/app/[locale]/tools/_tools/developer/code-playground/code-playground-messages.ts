export const codePlaygroundMessageKeys = [
  "Clear",
  "Reset",
  "Download",
  "Preview",
  "Editor",
  "Run",
  "Auto-run",
  "Template",
  "Blank",
  "Flexbox",
  "Canvas",
  "Console",
  "No console output yet.",
  "Preview of your code",
  "Run updates the preview; with auto-run on, it updates shortly after you stop typing.",
  "Code runs in a sandboxed frame that cannot reach the network, this page, or your data.",
  "Everything runs on this device. Nothing is uploaded.",
] as const;

export type CodePlaygroundMessageKey = (typeof codePlaygroundMessageKeys)[number];
