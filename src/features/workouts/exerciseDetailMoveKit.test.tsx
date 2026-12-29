/**
 * The MoveKit half of the exercise detail screen.
 *
 * WHAT IS WORTH TESTING HERE — the screen's value is that it degrades in three
 * distinct ways, and each degradation is a product promise rather than an
 * accident:
 *
 *  1. A coach's free-text name that MATCHES the catalogue gains muscles, cues
 *     and mistakes.
 *  2. A name that matches a LOCKED row still gains the muscle map, because
 *     MoveKit's licence covers the metadata — but gains no cues, because the
 *     locked rows genuinely carry none. "No cues" has to look deliberate, not
 *     broken.
 *  3. A name that matches NOTHING loses every MoveKit block but keeps the 3-D
 *     coach, because `resolveCoachAnimation` is total. This is the case that
 *     regresses silently if someone makes the demo conditional on the match.
 *
 * The existing prescription and error-state tests for this screen live in
 * `src/features/diet/screens.test.tsx`; this file deliberately only covers what
 * MoveKit added, so the two do not drift into asserting the same thing.
 */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import ExerciseDetailScreen from '../../../app/(tabs)/workout/exercise/[id]';
import { resetFake, setTable } from '../diet/fakeSupabase';

let mockParams: Record<string, string> = {};

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: () => true }),
  useLocalSearchParams: () => mockParams,
}));
jest.mock('../../services/supabase/client', () => ({
  supabase: jest.requireActual('../diet/fakeSupabase').fakeSupabase,
}));

const ok = (data: unknown) => ({ data, error: null });

async function renderScreen(ui: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return await render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 47, left: 0, right: 0, bottom: 34 },
      }}
    >
      <QueryClientProvider client={client}>{ui}</QueryClientProvider>
    </SafeAreaProvider>
  );
}

/** Seeds the one row `fetchExercise` reads, with the coach's own note blank by default. */
function seedExercise(name: string, extra: Record<string, unknown> = {}) {
  mockParams = { id: 'e1' };
  setTable('exercises', () =>
    ok({ name, reps_or_duration: '12 reps', detail: null, image_key: null, ...extra })
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  resetFake();
  mockParams = {};
});

describe('exercise detail — MoveKit metadata', () => {
  it('shows muscles, cues and mistakes for a name that matches a licensed row', async () => {
    seedExercise('Barbell Hip Thrust');
    await renderScreen(<ExerciseDetailScreen />);

    expect(await screen.findByTestId('exercise-demo')).toBeTruthy();
    expect(screen.getByTestId('exercise-muscles')).toBeTruthy();
    expect(screen.getByTestId('exercise-cues')).toBeTruthy();
    expect(screen.getByTestId('exercise-mistakes')).toBeTruthy();
    // Attributed rather than passed off as the coach's own words.
    expect(screen.getAllByText('From MoveKit').length).toBeGreaterThan(0);
  });

  it('keeps the muscle map but shows no cue blocks for a locked row', async () => {
    // Locked rows carry taxonomy (which the CC BY licence covers) but no cues.
    seedExercise('2-to-1 Landing');
    await renderScreen(<ExerciseDetailScreen />);

    expect(await screen.findByTestId('exercise-demo')).toBeTruthy();
    expect(screen.getByTestId('exercise-muscles')).toBeTruthy();
    expect(screen.queryByTestId('exercise-cues')).toBeNull();
    expect(screen.queryByTestId('exercise-mistakes')).toBeNull();
  });

  /**
   * The regression this guards: making the 3-D demo conditional on the MoveKit
   * match. `resolveCoachAnimation` works off the name alone, so an unmatched
   * exercise must still be demonstrated — losing that would leave the screen
   * with a prescription chip and nothing to show the member.
   */
  it('still renders the 3D coach when nothing in the catalogue matches', async () => {
    seedExercise('Coach Haleem special finisher', { detail: 'Three rounds, keep the core braced.' });
    await renderScreen(<ExerciseDetailScreen />);

    expect(await screen.findByTestId('exercise-demo')).toBeTruthy();
    expect(screen.queryByTestId('exercise-muscles')).toBeNull();
    expect(screen.queryByTestId('exercise-cues')).toBeNull();
    expect(screen.queryByTestId('exercise-mistakes')).toBeNull();
    // The coach's own note is never dropped, match or no match.
    expect(screen.getByText('Three rounds, keep the core braced.')).toBeTruthy();
  });

  it("keeps the coach's note alongside MoveKit's cues when both exist", async () => {
    seedExercise('Barbell Hip Thrust', { detail: 'Go lighter than last week.' });
    await renderScreen(<ExerciseDetailScreen />);

    expect(await screen.findByText('Go lighter than last week.')).toBeTruthy();
    expect(screen.getByText('How to do it')).toBeTruthy();
    expect(screen.getByTestId('exercise-cues')).toBeTruthy();
  });

  it('says so plainly when the coach left no note', async () => {
    seedExercise('Barbell Hip Thrust');
    await renderScreen(<ExerciseDetailScreen />);

    expect(await screen.findByText(/hasn't added notes for this one/)).toBeTruthy();
  });
});
