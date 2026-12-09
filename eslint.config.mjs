import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Local-only registry and prototype files used by `next dev`.
    ".local/**",
    // Worktrees made inside the checkout: each is a whole copy of the app, linted from its own folder.
    ".claude/**",
    // The desktop app's build: a staged copy of the studio, and the packaged app.
    "desktop/.stage/**",
    "desktop/out/**",
  ]),
  // The desktop app's main process is plain CommonJS, as Electron loads it.
  { files: ["desktop/**/*.cjs"], rules: { "@typescript-eslint/no-require-imports": "off" } },
]);

export default eslintConfig;
