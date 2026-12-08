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
  ]),
]);

export default eslintConfig;
