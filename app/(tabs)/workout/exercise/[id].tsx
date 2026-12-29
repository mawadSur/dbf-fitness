import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo } from 'react';
import { View } from 'react-native';

import { ExerciseDemo } from '../../../../src/components/exercises/ExerciseDemo';
import { MoveKitAttribution } from '../../../../src/components/exercises/MoveKitAttribution';
import { MuscleMap } from '../../../../src/components/exercises/MuscleMap';
import { friendlyErrorMessage } from '../../../../src/components/friendlyError';
import {
  Card,
  Chip,
  Heading,
  ScreenHeader,
  ScreenShell,
  SectionHeader,
  Skeleton,
  Text,
} from '../../../../src/components/ui';
import { useDelayedVisible } from '../../../../src/components/ui/useDelayedVisible';
import { RetryState } from '../../../../src/components/workout/ListStates';
import { resolveCoachAnimation } from '../../../../src/features/coach3d/resolve';
import { formatPrescription } from '../../../../src/features/exercises';
import { matchMoveKitExercise } from '../../../../src/features/movekit/match';
import { fetchExercise } from '../../../../src/features/workouts/queries';
import { space } from '../../../../src/theme/tokens';

/**
 * One exercise from the member's plan.
 *
 * WHAT CHANGED WHEN MOVEKIT ARRIVED — this screen used to show a single static
 * pictogram and whatever the coach typed. It now resolves the row against
 * MoveKit's 711-exercise catalogue and, when it finds a confident match, gains
 * the muscles worked, the audited cues and the common mistakes. Three things
 * about how that is done are deliberate:
 *
 *  1. THE MATCH MAY FAIL, AND THAT IS FINE. Coaches type names freely ("3 x
 *     slow incline push ups"), so `matchMoveKitExercise` returns `null` rather
 *     than a bad guess — a wrong exercise's coaching cues are worse than none.
 *     Every MoveKit-derived block below is therefore conditional, and the
 *     screen is complete without any of them.
 *  2. THE 3D COACH IS NOT CONDITIONAL. `resolveCoachAnimation` is total and
 *     works off the NAME alone, so even an exercise that matched nothing in the
 *     catalogue still gets Coach Haleem demonstrating the closest movement. The
 *     demo block is the one thing that never degrades.
 *  3. THE COACH'S OWN NOTES COME FIRST. MoveKit's cues are generic and
 *     excellent; the coach's note is specific to this member and this plan. So
 *     the coach's "How to do it" keeps its position directly under the
 *     prescription, and MoveKit's cues sit below as supporting detail that is
 *     clearly attributed rather than blended in.
 *
 * The query is untouched: `fetchExercise` still selects only
 * `EXERCISE_DETAIL_COLUMNS`, so the match runs off `name` and `image_key`. When
 * that query grows `exercise_key` (another stream owns it), passing it through
 * will make the match exact for rows a coach has keyed, with no change here
 * beyond one more field.
 */
export default function ExerciseDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['workout', 'exercise', id],
    queryFn: () => fetchExercise(id),
    enabled: !!id,
  });

  const showSkeleton = useDelayedVisible(isLoading);
  const back = () => router.back();
  // Built from whatever shape the row arrived in; see the chip below.
  const prescription = formatPrescription({
    repsOrDuration: data?.repsOrDuration ?? null,
    ...(data as Record<string, unknown> | undefined),
  });

  // Conservative: `null` when nothing in the catalogue is a confident match.
  const match = useMemo(
    () => (data ? matchMoveKitExercise({ name: data.name, imageKey: data.imageKey ?? null }) : null),
    [data],
  );

  // Total: always an animation, with or without a catalogue match.
  const coach = useMemo(() => {
    if (!data) return null;
    const movekit = match?.exercise;
    return resolveCoachAnimation({
      slug: movekit?.slug ?? null,
      name: data.name,
      aliases: movekit?.aliases,
      movementPattern: movekit?.movementPattern,
      primaryMuscles: movekit?.primaryMuscles,
      equipment: movekit?.equipment,
    });
  }, [data, match]);

  if (isLoading) {
    return (
      <ScreenShell
        insideTabs
        testID="exercise"
        header={<ScreenHeader title="Exercise" onBack={back} />}
      >
        <View
          style={{ gap: 16 }}
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel="Loading this exercise"
        >
          {showSkeleton ? (
            <>
              <Skeleton width="100%" height={180} radius={16} />
              <Skeleton width="60%" height={28} />
              <Skeleton width="35%" height={20} />
              <Skeleton width="100%" height={72} />
            </>
          ) : (
            <>
              <View style={{ height: 180 }} />
              <View style={{ height: 28 }} />
              <View style={{ height: 20 }} />
              <View style={{ height: 72 }} />
            </>
          )}
        </View>
      </ScreenShell>
    );
  }

  if (isError || !data || !coach) {
    return (
      <ScreenShell
        insideTabs
        testID="exercise"
        header={<ScreenHeader title="Exercise" onBack={back} />}
      >
        <RetryState
          title={friendlyErrorMessage(error, 'Could not load this exercise.')}
          message="Nothing was lost — this was only a problem loading it."
          onRetry={() => refetch()}
          testID="exercise-error"
        />
      </ScreenShell>
    );
  }

  const movekit = match?.exercise ?? null;

  return (
    <ScreenShell
      insideTabs
      testID="exercise"
      header={<ScreenHeader title={data.name} eyebrow="Exercise" onBack={back} />}
    >
      <View style={{ gap: space.xl, paddingBottom: space['2xl'] }}>
        <ExerciseDemo
          name={data.name}
          slug={movekit?.slug ?? null}
          animationId={coach.animationId}
          coachProps={coach.props}
          imageKey={data.imageKey}
          testID="exercise-demo"
        />

        <View style={{ gap: 4 }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {/* The icon is read off the MEANING of the prescription: a clock only for
                time, the barbell for rep counts, an arrow for distance. One chip renders
                all of them, so a fixed clock mislabelled half the data ("12 reps" behind
                a clock glyph).

                `formatPrescription` takes either shape — the structured columns
                (`prescription_mode`, `sets`, `reps_min`/`reps_max`, `seconds`, …) when the
                row has them, and the legacy free-text `reps_or_duration` when it does not —
                so this screen is already correct for rows written before and after that
                migration. `fetchExercise` does not select the structured columns yet
                (`src/features/workouts/queries.ts` belongs to another stream); the moment
                it does, they flow straight through. */}
            <Chip
              label={prescription.text}
              icon={prescription.icon}
              testID="exercise-prescription"
            />
          </View>
          {prescription.detail ? (
            <Text role="bodySm" tone="muted" testID="exercise-prescription-detail">
              {prescription.detail}
            </Text>
          ) : null}
        </View>

        <Card padding={16}>
          <View style={{ gap: 8 }}>
            <Heading level={3}>How to do it</Heading>
            {data.detail ? (
              <Text tone="secondary">{data.detail}</Text>
            ) : (
              <Text tone="muted">
                Your coach hasn&apos;t added notes for this one. Follow the movement above and ask
                them if anything feels off.
              </Text>
            )}
          </View>
        </Card>

        {/*
          Everything below comes from the MoveKit match and is absent when the
          coach's free-text name matched nothing confidently.
        */}
        {movekit ? (
          <>
            {movekit.primaryMuscles.length > 0 ? (
              <View style={{ gap: space.md }}>
                <SectionHeader title="Muscles worked" />
                <Card padding={16}>
                  <MuscleMap
                    primary={movekit.primaryMuscles}
                    secondary={movekit.secondaryMuscles}
                    view="both"
                    testID="exercise-muscles"
                  />
                </Card>
              </View>
            ) : null}

            {movekit.instructions.length > 0 ? (
              <View style={{ gap: space.md }}>
                <SectionHeader title="Technique cues" subtitle="From MoveKit" />
                <Card padding={16}>
                  <View style={{ gap: space.sm }} testID="exercise-cues">
                    {movekit.instructions.map((cue, index) => (
                      <View key={cue} style={{ flexDirection: 'row', gap: space.sm }}>
                        <Text role="bodySmMedium" tone="brand">
                          {index + 1}.
                        </Text>
                        <Text role="bodySm" tone="secondary" style={{ flex: 1 }}>
                          {cue}
                        </Text>
                      </View>
                    ))}
                  </View>
                </Card>
              </View>
            ) : null}

            {movekit.commonMistakes.length > 0 ? (
              <View style={{ gap: space.md }}>
                <SectionHeader title="Common mistakes" subtitle="From MoveKit" />
                <Card padding={16}>
                  <View style={{ gap: space.sm }} testID="exercise-mistakes">
                    {movekit.commonMistakes.map((mistake) => (
                      <View key={mistake} style={{ flexDirection: 'row', gap: space.sm }}>
                        <Text role="bodySmMedium" tone="warning">
                          •
                        </Text>
                        <Text role="bodySm" tone="secondary" style={{ flex: 1 }}>
                          {mistake}
                        </Text>
                      </View>
                    ))}
                  </View>
                </Card>
              </View>
            ) : null}

            <MoveKitAttribution />
          </>
        ) : null}
      </View>
    </ScreenShell>
  );
}
