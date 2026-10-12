module.exports = {
  preset: 'jest-expo',
  // After the environment, so it runs once per test file before any QueryClient exists.
  // The preset defines no setupFilesAfterEnv, so this does not override anything of its own.
  setupFilesAfterEnv: ['<rootDir>/src/test/jestSetup.ts'],
  // Agent worktrees under .claude/ (git-ignored) are full checkouts with their own node_modules;
  // without this Jest runs every suite once per worktree, against the wrong React copy.
  testPathIgnorePatterns: ['/node_modules/', '<rootDir>/.claude/'],
  modulePathIgnorePatterns: ['<rootDir>/.claude/'],
};
