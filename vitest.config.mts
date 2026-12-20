import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const serverOnlyAlias = fileURLToPath(new URL("./test/server-only.ts", import.meta.url));
const nextFontGoogleAlias = fileURLToPath(new URL("./test/next-font-google.ts", import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      "server-only": serverOnlyAlias,
    },
  },
  test: {
    maxWorkers: 1,
    projects: [
      {
        test: {
          name: "gridlock",
          root: "./apps/gridlock",
          environment: "node",
          include: ["src/**/*.test.ts"],
        },
      },
      {
        resolve: {
          alias: { "server-only": serverOnlyAlias },
        },
        test: {
          name: "web",
          root: "./apps/web",
          environment: "node",
          include: ["**/*.test.ts"],
        },
      },
      {
        resolve: {
          alias: { "next/font/google": nextFontGoogleAlias, "server-only": serverOnlyAlias },
        },
        test: {
          name: "web-ui",
          root: "./apps/web",
          environment: "jsdom",
          isolate: false,
          setupFiles: [fileURLToPath(new URL("./packages/ui/vitest.setup.ts", import.meta.url))],
          include: ["components/**/*.test.tsx", "app/**/*.test.tsx"],
        },
      },
    ],
  },
});
