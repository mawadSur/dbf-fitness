// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require("eslint-config-expo/flat");

module.exports = defineConfig([
  expoConfig,
  {
    // Edge Function entrypoints target Deno (npm: imports, Deno globals); their pure logic.ts is still linted.
    // .claude/ holds git-ignored agent worktrees (full checkouts), never this tree's source.
    ignores: ["dist/*", "supabase/functions/**/index.ts", ".claude/**"],
  }
]);
