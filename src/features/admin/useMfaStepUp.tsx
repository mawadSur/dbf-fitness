import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react';

import { MfaChallengePrompt } from '../../components/admin/MfaChallengePrompt';
import { needsStepUp } from './mfa';

type RetryOption<E> = boolean | number | ((failureCount: number, error: E) => boolean) | undefined;

/**
 * Wraps a query's `retry` so a step-up failure is never retried: by the time a query sees
 * `mfa_required`, mfa.run already prompted and the admin cancelled, so a retry would only reopen
 * the prompt. Every other error keeps the client's own policy (`inherited`).
 */
export function withoutStepUpRetry<E>(inherited: RetryOption<E>) {
  return (failureCount: number, error: E): boolean => {
    if (needsStepUp(error)) return false;
    if (typeof inherited === 'function') return inherited(failureCount, error);
    if (typeof inherited === 'number') return failureCount < inherited;
    return inherited ?? failureCount < 3;
  };
}

type Pending = { resolve: (verified: boolean) => void };

export type MfaStepUp = {
  /**
   * Runs `task`. If it fails with `mfa_required` (admin RPC) or `insufficient_aal` (GoTrue), the
   * code prompt opens; once the admin confirms a code the task is retried EXACTLY once. If they
   * cancel, the original error is rethrown so the screen shows its usual admin copy.
   */
  run: <T>(task: () => Promise<T>) => Promise<T>;
  /** Render this once, anywhere in the screen. It is a Modal, so placement does not matter. */
  prompt: ReactElement;
  isPrompting: boolean;
};

/**
 * Wraps admin calls so an aal1 session is upgraded in place instead of dead-ending.
 *
 *     const mfa = useMfaStepUp();
 *     await mfa.run(() => markPaid(input));
 *     ...
 *     return <>{form}{mfa.prompt}</>;
 *
 * Only one prompt is ever open: a second `mfa_required` while the first prompt is up waits on
 * the same answer rather than stacking modals.
 */
export function useMfaStepUp(): MfaStepUp {
  const [isPrompting, setIsPrompting] = useState(false);
  const waiters = useRef<Pending[]>([]);

  const settle = useCallback((verified: boolean) => {
    const pending = waiters.current;
    waiters.current = [];
    setIsPrompting(false);
    pending.forEach((waiter) => waiter.resolve(verified));
  }, []);

  // A screen that unmounts mid-prompt must not leave its callers awaiting forever.
  useEffect(() => () => settle(false), [settle]);

  const run = useCallback(async <T,>(task: () => Promise<T>): Promise<T> => {
    try {
      return await task();
    } catch (error) {
      if (!needsStepUp(error)) throw error;
      const verified = await new Promise<boolean>((resolve) => {
        waiters.current.push({ resolve });
        setIsPrompting(true);
      });
      if (!verified) throw error;
      return task();
    }
  }, []);

  const prompt = (
    <MfaChallengePrompt
      visible={isPrompting}
      onVerified={() => settle(true)}
      onCancel={() => settle(false)}
    />
  );

  return { run, prompt, isPrompting };
}
