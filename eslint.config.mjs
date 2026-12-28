import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // The layers point one way: app -> components -> lib. See docs/architecture.md.
  {
    files: ["src/lib/**/*.ts"],
    // Client hooks that drive a component of ours (toast, route progress).
    ignores: ["src/lib/use-*.ts", "src/lib/chat-alerts.ts"],
    rules: {
      "@typescript-eslint/no-restricted-imports": ["error", {
        patterns: [{
          group: ["@/components/*", "@/app/*"],
          message: "src/lib can't depend on screens. Move the shared part into src/lib.",
          allowTypeImports: true,
        }],
      }],
    },
  },
  {
    files: ["src/components/**/*.{ts,tsx}"],
    rules: {
      "@typescript-eslint/no-restricted-imports": ["error", {
        patterns: [{
          group: ["@/lib/supabase/service"],
          message: "The service key skips every access rule. Use it from a server action or src/lib/data.",
        }],
        paths: [{
          name: "server-only",
          message: "Server reads live in src/lib (data/, or the feature's own folder), not next to the screen.",
        }],
      }],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // The Expo app has its own toolchain and lint setup.
    "mobile/**",
  ]),
]);

export default eslintConfig;
