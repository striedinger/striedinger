import { describe, expect, it } from "vitest";

import { analyzeFolder, findLargestFiles, summarizeByExtension } from "./analyze-folder";

function picked(path: string, size: number) {
  return { file: new File([new Uint8Array(size)], path.slice(path.lastIndexOf("/") + 1)), path };
}

describe("analyzeFolder", function () {
  const analysis = analyzeFolder(
    [
      picked("project/src/app.ts", 300),
      picked("project/src/lib/util.ts", 100),
      picked("project/assets/logo.png", 900),
      picked("project/README", 50),
    ],
    ["project/empty"],
  );

  it("uses a single top-level folder as the root and totals every level", function () {
    expect(analysis.root.path).toBe("project");
    expect(analysis.root.size).toBe(1350);
    expect(analysis.root.fileCount).toBe(4);
    const source = analysis.root.folders.find(function isSource(folder) {
      return folder.name === "src";
    });
    expect(source?.size).toBe(400);
    expect(source?.fileCount).toBe(2);
    expect(analysis.folderCount).toBe(4);
  });

  it("groups by extension and finds the largest files", function () {
    expect(
      summarizeByExtension(analysis.files).map(function describeSummary(summary) {
        return [summary.extension, summary.count, summary.size];
      }),
    ).toEqual([
      ["png", 1, 900],
      ["ts", 2, 400],
      ["", 1, 50],
    ]);
    expect(
      findLargestFiles(analysis.files, 2).map(function selectName(file) {
        return file.name;
      }),
    ).toEqual(["logo.png", "app.ts"]);
  });
});
