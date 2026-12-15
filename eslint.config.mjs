import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // Pre-existing shop UI patterns; keep CI green while tightening gradually.
      "@typescript-eslint/no-explicit-any": "warn",
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/purity": "warn",
      "react/no-unescaped-entities": "warn",
    },
  },
  globalIgnores([
    ".next/**",
    ".vercel/**",
    "node_modules/**",
    "out/**",
    "build/**",
    "dist/**",
    "scripts/**",
    "supabase/**",
    "tests/**",
    "next-env.d.ts",
    "*.md",
  ]),
]);

export default eslintConfig;

