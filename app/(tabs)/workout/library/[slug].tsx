/**
 * One exercise from the MoveKit library, in full.
 *
 * WHY IT IS A SEPARATE ROUTE FROM `workout/exercise/[id]` — they are addressed
 * by different things and arrive by different roads. `exercise/[id]` is a row of
 * DBF's own Supabase `exercises` table, keyed by a UUID, and it carries the
 * COACH'S prescription (sets, reps, rest) because the member got there from
 * their plan. This one is keyed by a MoveKit SLUG, has no prescription at all,
 * and exists to answer "how is this movement done". Collapsing them would mean
 * one screen with two mutually exclusive halves and a nullable id of two
 * different kinds.
 *
 * WHAT IS SHARED — everything that is really about the MOVEMENT rather than
 * about the plan: `ExerciseDemo` (the 3D Coach / clip / photo switch),
 * `MuscleMap`, and the cue and mistake lists. `exercise/[id]` renders the same
 * blocks under the coach's prescription, so the two screens stay consistent
 * without either owning the other.
 *
 * NO LOADING OR ERROR STATE — the catalogue is a bundled asset, so the lookup
 * is a synchronous `Map` hit. The only failure mode is a slug that is not in
 * the catalogue (a stale deep link, or a pack that was removed), which is a
 * genuine not-found rather than a transient error, so it gets an `EmptyState`
 * and a way back rather than a retry button.
 *
 * ABOUT THE CUES — MoveKit's `instructions` and `commonMistakes` are its audited
 * coaching copy, and the API only sends them for exercises the account is
 * LICENSED for: twelve of the 711 today. The blocks below therefore treat empty
 * as normal and say so plainly instead of rendering an empty card. The 3D Coach
 * still demonstrates every one of them, which is the point of having built it.
 */

import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo } from 'react';
import { View } from 'react-native';

import { ExerciseDemo } from '../../../../src/components/exercises/ExerciseDemo';
import { MoveKitAttribution } from '../../../../src/components/exercises/MoveKitAttribution';
import { MuscleMap } from '../../../../src/components/exercises/MuscleMap';
import {
  Badge,
  Card,
  Chip,
  EmptyState,
  ScreenHeader,
  ScreenShell,
  SectionHeader,
  Text,
} from '../../../../src/components/ui';
import { resolveCoachAnimation } from '../../../../src/features/coach3d/resolve';
import { moveKitBySlug } from '../../../../src/features/movekit/catalog';
import type { MoveKitExercise } from '../../../../src/features/movekit/types';
import { space } from '../../../../src/theme/tokens';

export default function LibraryExerciseScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const router = useRouter();
  const back = () => router.back();

  const exercise = useMemo(() => (slug ? moveKitBySlug(slug) : null), [slug]);

  // Resolved from the full row, so the animation and its props use the real
  // equipment ("Dumbbell Bench Press" gets a bench and dumbbells, not a bar).
  const match = useMemo(
    () =>
      exercise
        ? resolveCoachAnimation({
            slug: exercise.slug,
            name: exercise.name,
            aliases: exercise.aliases,
            movementPattern: exercise.movementPattern,
            primaryMuscles: exercise.primaryMuscles,
            equipment: exercise.equipment,
          })
        : null,
    [exercise],
  );

  if (!exercise || !match) {
    return (
      <ScreenShell
        insideTabs
        testID="library-exercise"
        header={<ScreenHeader title="Exercise" onBack={back} />}
      >
        <EmptyState
          icon="search"
          title="That exercise is not in the library"
          message="It may have been renamed or removed. Search the library again to find it."
          actionLabel="Back to the library"
          onAction={back}
          testID="library-exercise-missing"
        />
      </ScreenShell>
    );
  }

  return (
    <ScreenShell
      insideTabs
      testID="library-exercise"
      header={<ScreenHeader title={exercise.name} eyebrow="Exercise library" onBack={back} />}
    >
      <View style={{ gap: space.xl, paddingBottom: space['2xl'] }}>
        <ExerciseDemo
          name={exercise.name}
          slug={exercise.slug}
          animationId={match.animationId}
          coachProps={match.props}
          testID="library-exercise-demo"
        />

        <FactChips exercise={exercise} />

        {exercise.description ? (
          <Text role="bodyLg" tone="secondary" testID="library-exercise-description">
            {exercise.description}
          </Text>
        ) : null}

        <View style={{ gap: space.md }}>
          <SectionHeader title="Muscles worked" />
          <Card padding={16}>
            <MuscleMap
              primary={exercise.primaryMuscles}
              secondary={exercise.secondaryMuscles}
              view="both"
              testID="library-exercise-muscles"
            />
          </Card>
        </View>

        <CueList
          title="How to do it"
          items={exercise.instructions}
          emptyMessage="MoveKit's written cues for this one come with its pack. Watch the 3D Coach above and ask Coach Haleem if anything feels off."
          testID="library-exercise-cues"
          ordered
        />

        <CueList
          title="Common mistakes"
          items={exercise.commonMistakes}
          emptyMessage="No audited mistake list for this movement yet."
          testID="library-exercise-mistakes"
        />

        {exercise.aliases.length > 0 ? (
          <View style={{ gap: space.sm }}>
            <SectionHeader title="Also called" />
            <Text role="bodySm" tone="muted" testID="library-exercise-aliases">
              {exercise.aliases.join(' · ')}
            </Text>
          </View>
        ) : null}

        <MoveKitAttribution />
      </View>
    </ScreenShell>
  );
}

/** Difficulty, pattern and kit — the facts a member scans before committing. */
function FactChips({ exercise }: { exercise: MoveKitExercise }) {
  return (
    <View
      style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}
      testID="library-exercise-facts"
    >
      <Badge label={exercise.difficulty} tone="neutral" />
      {exercise.movementPattern.map((pattern) => (
        <Chip key={pattern} label={pattern} />
      ))}
      {exercise.equipment.map((item) => (
        <Chip key={item} label={item} icon="workout" />
      ))}
    </View>
  );
}

/**
 * A numbered cue list, or an honest line when MoveKit sent none.
 *
 * `ordered` is what separates the two uses: instructions are a SEQUENCE and are
 * numbered, mistakes are a set and get bullets. Numbering a set of mistakes
 * would imply an order of operations that is not there.
 */
function CueList({
  title,
  items,
  emptyMessage,
  ordered = false,
  testID,
}: {
  title: string;
  items: readonly string[];
  emptyMessage: string;
  ordered?: boolean;
  testID: string;
}) {
  return (
    <View style={{ gap: space.md }}>
      <SectionHeader title={title} />
      <Card padding={16}>
        {items.length === 0 ? (
          <Text role="bodySm" tone="muted" testID={`${testID}-empty`}>
            {emptyMessage}
          </Text>
        ) : (
          <View style={{ gap: space.sm }} testID={testID}>
            {items.map((item, index) => (
              <View key={item} style={{ flexDirection: 'row', gap: space.sm }}>
                <Text role="bodySmMedium" tone="brand">
                  {ordered ? `${index + 1}.` : '•'}
                </Text>
                <Text role="bodySm" tone="secondary" style={{ flex: 1 }}>
                  {item}
                </Text>
              </View>
            ))}
          </View>
        )}
      </Card>
    </View>
  );
}
