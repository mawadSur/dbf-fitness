module.exports = {
  preset: 'jest-expo',
  // After the environment, so it runs once per test file before any QueryClient exists.
  // The preset defines no setupFilesAfterEnv, so this does not override anything of its own.
  setupFilesAfterEnv: ['<rootDir>/src/test/jestSetup.ts'],
};
