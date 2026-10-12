/**
 * Jest-only setup (wired through `setupFilesAfterEnv` in jest.config.js). Nothing here ships.
 *
 * THE LEAK THIS FIXES — "A worker process has failed to exit gracefully and has been force
 * exited". Every TanStack query and MUTATION schedules a garbage-collection timer when its last
 * observer goes away (`gcTime`, 5 minutes by default; some hooks use 60 s). Screen tests
 * unmount after each case, so dozens of suites left 60 s / 300 s timers alive in the worker,
 * and Jest had to kill it. Traced per file with a timer-wrapping setup: every leaked handle was
 * `Removable.scheduleGc` (query-core/src/removable.ts) via `timeoutManager.setTimeout`.
 *
 * Setting `gcTime` in every test's QueryClient fixes one file at a time and regresses with the
 * next test that forgets (mutations in particular were never configured anywhere). Instead,
 * TanStack's own seam: a timeout provider whose timers are `unref()`ed, so a pending GC never
 * keeps the process alive. Timing is otherwise identical, and fake timers still work — the
 * provider calls whatever `setTimeout` is global at the moment, and `unref` is optional.
 */
import { timeoutManager, type ManagedTimerId, type TimeoutCallback } from '@tanstack/react-query';

type Unrefable = { unref?: () => unknown };

function unref<T>(id: T): T {
  (id as Unrefable | null)?.unref?.();
  return id;
}

timeoutManager.setTimeoutProvider<ManagedTimerId>({
  setTimeout: (callback: TimeoutCallback, delay: number) =>
    unref(setTimeout(callback, delay)) as unknown as ManagedTimerId,
  clearTimeout: (id) => clearTimeout(id as unknown as ReturnType<typeof setTimeout>),
  setInterval: (callback: TimeoutCallback, delay: number) =>
    unref(setInterval(callback, delay)) as unknown as ManagedTimerId,
  clearInterval: (id) => clearInterval(id as unknown as ReturnType<typeof setInterval>),
});
