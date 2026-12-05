import { describe, expect, it } from "vitest";

import { isUnsafeArchivePath, sanitizeArchivePath } from "./archive-paths";

describe("archive paths", function () {
  it("flags entries that would escape the extraction folder", function () {
    expect(isUnsafeArchivePath("../etc/passwd")).toBe(true);
    expect(isUnsafeArchivePath("docs/../../x")).toBe(true);
    expect(isUnsafeArchivePath("/absolute/file")).toBe(true);
    expect(isUnsafeArchivePath("C:\\Windows\\x.dll")).toBe(true);
    expect(isUnsafeArchivePath("docs/readme..md")).toBe(false);
  });

  it("rewrites any path into a relative one", function () {
    expect(sanitizeArchivePath("C:\\Users\\me\\..\\photo.jpg")).toBe("Users/me/photo.jpg");
    expect(sanitizeArchivePath("/./a//b/../c.txt")).toBe("a/b/c.txt");
  });
});
