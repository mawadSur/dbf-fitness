/**
 * The test double for `react-native-webview`, wired in by `moduleNameMapper` in
 * `jest.config.js`.
 *
 * WHY A HAND-WRITTEN DOUBLE RATHER THAN `jest.mock(…)` AT EACH CALL SITE — two
 * reasons, and the second is the one that forced it:
 *
 *  1. The real package is raw ESM (`import WebView from './lib/WebView'`) and
 *     sits outside jest-expo's `transformIgnorePatterns` allowlist, so merely
 *     importing it throws a parse error before any test body runs. A per-file
 *     `jest.mock` would still have to resolve the module path, and every new
 *     test touching the 3D Coach would have to remember to add one.
 *  2. A real WebView is a native view with no behaviour under the test
 *     renderer: it never loads the document, never fires `onMessage`, and its
 *     ref methods do not exist. Tests that want to prove "the right scene HTML
 *     reached the view" need to READ the html, which means the double has to
 *     put it somewhere queryable.
 *
 * So this renders a plain `View` that carries the document on a prop the tests
 * can assert against, and exposes the two imperative methods the 3D Coach
 * viewer actually calls — `postMessage` and `injectJavaScript` — as no-ops, so
 * a component may drive the scene without a ref guard that only exists for
 * tests.
 *
 * It deliberately does NOT simulate loading: a test that wants the "ready"
 * handshake calls `onMessage` itself with a synthetic event, which keeps the
 * timing explicit in the test rather than hidden in this file.
 */

import { forwardRef, useImperativeHandle, type Ref } from 'react';
import { View } from 'react-native';

/** The subset of the real `WebViewProps` the 3D Coach viewer uses. */
export type MockWebViewProps = {
  source?: { html?: string; uri?: string; baseUrl?: string };
  /** Real signature is `(event: WebViewMessageEvent) => void`; tests pass a synthetic one. */
  onMessage?: (event: { nativeEvent: { data: string } }) => void;
  onError?: () => void;
  onHttpError?: () => void;
  onLoadEnd?: () => void;
  originWhitelist?: readonly string[];
  javaScriptEnabled?: boolean;
  domStorageEnabled?: boolean;
  scrollEnabled?: boolean;
  bounces?: boolean;
  allowsInlineMediaPlayback?: boolean;
  mediaPlaybackRequiresUserAction?: boolean;
  androidLayerType?: 'none' | 'software' | 'hardware';
  setSupportMultipleWindows?: boolean;
  style?: unknown;
  testID?: string;
  accessibilityLabel?: string;
};

/** The imperative handle the viewer drives the scene through. */
export type MockWebViewRef = {
  postMessage: (message: string) => void;
  injectJavaScript: (script: string) => void;
  reload: () => void;
};

function MockWebViewImpl(props: MockWebViewProps, ref: Ref<MockWebViewRef>) {
  useImperativeHandle(
    ref,
    () => ({
      postMessage: () => {},
      injectJavaScript: () => {},
      reload: () => {},
    }),
    [],
  );

  const { testID, accessibilityLabel, source, style } = props;

  return (
    <View
      testID={testID ?? 'mock-webview'}
      accessibilityLabel={accessibilityLabel}
      style={style as never}
      // The document is carried on a prop so a test can assert the scene that
      // was handed to the view without reaching into module internals.
      accessibilityValue={{ text: source?.html ?? '' }}
    />
  );
}

export const WebView = forwardRef<MockWebViewRef, MockWebViewProps>(MockWebViewImpl);
WebView.displayName = 'WebView';

export default WebView;
