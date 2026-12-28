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
    // 로컬 데이터 폴더(gitignore) — 저장소에 없는 실험 스크립트 · 백업이 놓일 수 있어 검사하지 않는다.
    ".data/**",
  ]),
]);

export default eslintConfig;
