module.exports = {
  preset: 'jest-expo',
  // `react-native-webview` ships raw ESM (`import WebView from './lib/WebView'`) and is NOT in
  // jest-expo's `transformIgnorePatterns` allowlist, so Jest cannot parse it — and even if it
  // could, a real WebView cannot run under the test renderer. jest-expo already mocks the
  // ExpoVideo native module for us, so this is the one module that needs redirecting.
  //
  // It is a `moduleNameMapper` entry rather than a root `__mocks__/` folder on purpose: Jest
  // only auto-mocks a node_modules package from a `__mocks__` directory adjacent to
  // `node_modules`, i.e. the repo root, and this project keeps working files out of the root.
  //
  // `expo-video` needs one for a different reason: jest-expo stubs the ExpoVideo NATIVE
  // module, but the package declares `class VideoPlayer extends <native class>` at import
  // time, so with an undefined base the mere IMPORT throws "Cannot read properties of
  // undefined (reading 'prototype')" — which then fails every suite that transitively
  // reaches a video player, including ones that render an unrelated route.
  moduleNameMapper: {
    '^react-native-webview$': '<rootDir>/src/test/mocks/reactNativeWebview.tsx',
    '^expo-video$': '<rootDir>/src/test/mocks/expoVideo.tsx',
  },
  // Half the cores, not all of them: on a busy laptop (Docker + the local Supabase stack + Chrome)
  // one worker per core starved the render-heavy suites and tripped the 5s timeout at random.
  // Capping concurrency fixes that without raising any timeout that would hide a real hang.
  maxWorkers: '50%',
};
