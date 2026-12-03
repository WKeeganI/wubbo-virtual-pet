// @ts-check
import js from "@eslint/js";
import prettier from "eslint-config-prettier";
import { defineConfig, globalIgnores } from "eslint/config";
import tseslint from "typescript-eslint";

const brainPurityMessage =
  "packages/brain must stay pure: pass time (dtSeconds, nowMs) and a seeded RNG in instead. See docs/decisions/0001-pure-brain.md.";

export default defineConfig(
  globalIgnores(["**/node_modules/", "**/dist/", "**/coverage/"]),

  js.configs.recommended,
  tseslint.configs.strictTypeChecked,
  tseslint.configs.stylisticTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        // Type-aware linting: rules can use the TypeScript type checker (e.g. to catch
        // unhandled promises). Each file is checked with its nearest tsconfig.json.
        projectService: { allowDefaultProject: ["eslint.config.js"] },
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/no-import-type-side-effects": "error",
    },
  },
  {
    files: ["**/*.js"],
    extends: [tseslint.configs.disableTypeChecked],
  },

  // The brain may not read the clock, roll its own dice or do I/O. tsconfig already blocks
  // Node and browser APIs; these rules catch the ES built-ins that are impure.
  {
    files: ["packages/brain/**/*.ts"],
    rules: {
      "no-restricted-properties": [
        "error",
        { object: "Math", property: "random", message: brainPurityMessage },
        { object: "Date", property: "now", message: brainPurityMessage },
      ],
      "no-restricted-syntax": [
        "error",
        {
          selector: "NewExpression[callee.name='Date'][arguments.length=0]",
          message: brainPurityMessage,
        },
        { selector: "CallExpression[callee.name='Date']", message: brainPurityMessage },
      ],
    },
  },
  {
    files: ["packages/brain/src/**/*.ts"],
    ignores: ["**/*.test.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              regex: "^(?!\\.{1,2}/)",
              message: "packages/brain has no dependencies: only relative imports are allowed.",
            },
          ],
        },
      ],
    },
  },

  // Must be last: turns off style rules that Prettier handles.
  prettier,
);
