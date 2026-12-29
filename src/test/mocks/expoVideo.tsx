/**
 * The test double for `expo-video`, wired in by `moduleNameMapper` in
 * `jest.config.js`.
 *
 * WHY IT IS NEEDED EVEN THOUGH jest-expo "MOCKS expo-video" — jest-expo's
 * `moduleMocks/expoModules.js` stubs the NATIVE module registration for
 * `ExpoVideo`, which is enough for a module that only calls functions on it.
 * `expo-video` does something stronger: `VideoPlayer` is a CLASS that extends
 * the native shared-object class, so loading the package evaluates
 * `class VideoPlayer extends NativeModule.VideoPlayer` at import time. Under
 * Jest that base is `undefined`, and the import throws
 * `TypeError: Cannot read properties of undefined (reading 'prototype')`
 * before any test body runs.
 *
 * That failure is not local to the component under test. It propagates up every
 * import chain that reaches a video player, which is how adding `MoveKitVideo`
 * to the exercise screen broke `src/features/diet/screens.test.tsx` — a suite
 * that has nothing to do with video and merely renders a route that now,
 * transitively, imports one. So the double is registered globally rather than
 * per-test-file.
 *
 * WHAT IT HAS TO GET RIGHT — two things, and both were found by the components
 * actually using them rather than guessed:
 *
 *  1. `useEvent` from the `expo` package (which is NOT mocked, and should not
 *     be) subscribes with `eventEmitter.addListener(name, cb)` and expects a
 *     `{ remove() }` subscription back. So the player has to be a real little
 *     event emitter, not a bag of properties — otherwise every component using
 *     `useEvent(player, 'statusChange', …)` throws on mount.
 *  2. `useVideoPlayer` must return a STABLE instance across renders. The real
 *     hook does, and `MoveKitVideo` has `player` in a `useEffect` dependency
 *     array — a fresh object per render would make that effect fire forever.
 *
 * The double starts PAUSED with `status: 'readyToPlay'`, which is the state
 * that makes `MoveKitVideo` show its poster. A test that wants the playing
 * state calls `player.play()`, and a test that wants the failure path sets
 * `status` and emits `statusChange` itself — both explicit in the test rather
 * than hidden here.
 */

import { useState } from 'react';
import { View } from 'react-native';

/** The event payloads the app's components actually listen for. */
type StatusChange = { status: string; oldStatus?: string; error?: unknown };
type PlayingChange = { isPlaying: boolean; oldIsPlaying?: boolean };
type EventPayload = StatusChange | PlayingChange;
type Listener = (payload: never) => void;

export type MockVideoSource = number | string | { uri?: string } | null;

/**
 * A minimal stand-in for `VideoPlayer`: the properties the app sets, the two
 * methods it calls, and just enough `EventEmitter` surface for `useEvent`.
 */
export class VideoPlayer {
  loop = false;
  muted = false;
  volume = 1;
  playbackRate = 1;
  audioMixingMode = 'auto';
  /** `readyToPlay` is the state that makes a player show its poster, not a black frame. */
  status = 'readyToPlay';
  playing = false;
  readonly source: MockVideoSource;

  private readonly listeners = new Map<string, Set<Listener>>();

  constructor(source: MockVideoSource) {
    this.source = source;
  }

  addListener(name: string, listener: Listener): { remove: () => void } {
    const set = this.listeners.get(name) ?? new Set<Listener>();
    set.add(listener);
    this.listeners.set(name, set);
    return {
      remove: () => {
        this.listeners.get(name)?.delete(listener);
      },
    };
  }

  removeListener(name: string, listener: Listener): void {
    this.listeners.get(name)?.delete(listener);
  }

  removeAllListeners(name: string): void {
    this.listeners.delete(name);
  }

  /** Test hook: deliver an event exactly as the native player would. */
  emit(name: string, payload: EventPayload): void {
    for (const listener of this.listeners.get(name) ?? []) {
      (listener as (value: EventPayload) => void)(payload);
    }
  }

  play(): void {
    if (this.playing) return;
    this.playing = true;
    this.emit('playingChange', { isPlaying: true, oldIsPlaying: false });
  }

  pause(): void {
    if (!this.playing) return;
    this.playing = false;
    this.emit('playingChange', { isPlaying: false, oldIsPlaying: true });
  }

  replace(): void {}
  replaceAsync(): Promise<void> {
    return Promise.resolve();
  }
  seekBy(): void {}
  replay(): void {}
  release(): void {
    this.listeners.clear();
  }
}

/**
 * Stable per-component-instance, like the real hook.
 *
 * A LAZY `useState` initialiser rather than `useRef` or `useMemo`, for three
 * separate reasons: React may discard a `useMemo` value, so a player could
 * silently become a new object and re-fire every effect that depends on it; a
 * `useRef` would mean reading `ref.current` during render, which the React
 * compiler rightly rejects; and the initialiser runs exactly once, which is the
 * guarantee `setup` needs — it configures `loop`, `muted` and
 * `audioMixingMode`, and must not run again on every render.
 */
export function useVideoPlayer(
  source: MockVideoSource,
  setup?: (player: VideoPlayer) => void,
): VideoPlayer {
  const [player] = useState(() => {
    const instance = new VideoPlayer(source);
    setup?.(instance);
    return instance;
  });
  return player;
}

export type MockVideoViewProps = {
  player?: VideoPlayer;
  nativeControls?: boolean;
  contentFit?: string;
  allowsFullscreen?: boolean;
  allowsPictureInPicture?: boolean;
  style?: unknown;
  testID?: string;
  accessible?: boolean;
  accessibilityLabel?: string;
};

export function VideoView({ testID, style, accessible, accessibilityLabel }: MockVideoViewProps) {
  return (
    <View
      testID={testID ?? 'mock-video-view'}
      accessible={accessible}
      accessibilityLabel={accessibilityLabel}
      style={style as never}
    />
  );
}

export const VideoAirPlayButton = VideoView;

export function isPictureInPictureSupported(): boolean {
  return false;
}

export function createVideoPlayer(source: MockVideoSource): VideoPlayer {
  return new VideoPlayer(source);
}
