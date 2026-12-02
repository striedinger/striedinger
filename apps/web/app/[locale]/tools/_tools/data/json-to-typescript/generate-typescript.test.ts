import { describe, expect, it } from "vitest";

import type { TypeScriptOptions } from "./generate-typescript";

import { generateTypeScript, singularize, toTypeName } from "./generate-typescript";

const options: TypeScriptOptions = {
  declaration: "interface",
  exportTypes: true,
  optionalProperties: true,
  output: "typescript",
  readonly: false,
  rootName: "root",
};

describe("generateTypeScript", function () {
  it("names nested objects and merges array items into optional fields and unions", function () {
    const code = generateTypeScript(
      [
        {
          id: 1,
          "display name": "Ada",
          users: [
            { name: "a", age: 3 },
            { name: "b", age: null, admin: true },
          ],
          address: { city: "X" },
          values: [1, "two"],
        },
      ],
      options,
    );
    expect(code).toBe(`export interface Root {
  id: number;
  "display name": string;
  users: User[];
  address: Address;
  values: (string | number)[];
}

export interface User {
  name: string;
  age: number | null;
  admin?: boolean;
}

export interface Address {
  city: string;
}
`);
  });

  it("writes type aliases, readonly members, and no exports on request", function () {
    const code = generateTypeScript([[{ tags: ["a"] }]], {
      ...options,
      declaration: "type",
      readonly: true,
      exportTypes: false,
      rootName: "posts",
    });
    expect(code).toBe(`type Posts = readonly Post[];

type Post = {
  readonly tags: readonly string[];
};
`);
  });

  it("reuses one declaration for identical structures", function () {
    const code = generateTypeScript([{ from: { x: 1, y: 2 }, to: { x: 3, y: 4 } }], options);
    expect(code).toContain("from: From;");
    expect(code).toContain("to: From;");
    expect(code.match(/interface/g)).toHaveLength(2);
  });

  it("generates Zod schemas with nested schemas declared first", function () {
    const code = generateTypeScript(
      [
        { id: 1, owner: { name: "a" } },
        { id: 2.5, note: null },
      ],
      {
        ...options,
        output: "zod",
      },
    );
    expect(code).toBe(`import { z } from "zod";

export const OwnerSchema = z.object({
  name: z.string(),
});

export type Owner = z.infer<typeof OwnerSchema>;

export const RootSchema = z.object({
  id: z.number(),
  owner: OwnerSchema.optional(),
  note: z.null().optional(),
});

export type Root = z.infer<typeof RootSchema>;
`);
  });
});

describe("naming", function () {
  it("builds PascalCase names and singular item names", function () {
    expect(toTypeName("user_profile-data")).toBe("UserProfileData");
    expect(toTypeName("3d model")).toBe("T3dModel");
    expect(singularize("Categories")).toBe("Category");
    expect(singularize("Boxes")).toBe("Box");
    expect(singularize("Status")).toBe("Status");
  });
});
