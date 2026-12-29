/**
 * The Exercise Library: search and filter MoveKit's whole 711-exercise
 * catalogue.
 *
 * WHY THIS SCREEN EXISTS ALONGSIDE THE PLAN — `app/(tabs)/workout/index.tsx`
 * answers "what am I doing today", which is a short, coach-authored list. This
 * answers a different question: "how do I do a movement I have heard of, or
 * what could I do for this muscle with this kit". Those want opposite
 * affordances, so they are separate screens rather than one screen with a mode.
 *
 * WHY IT IS ENTIRELY LOCAL — the catalogue is a bundled JSON asset
 * (`src/features/movekit/data/catalog.json`, synced at author time by
 * `npm run movekit:catalog`), so search and filtering are synchronous pure
 * functions over an in-memory array. There is no query, no spinner, no error
 * state and no empty-because-offline state: a member in a gym basement gets the
 * same library as one on wi-fi. That is also why there is no `useQuery` here
 * while every other list screen in the app has one.
 *
 * PERFORMANCE — 711 rows is small enough to filter on every keystroke (measured
 * well under a frame), but large enough that the LIST must be virtualised and
 * the row component must not re-render on unrelated state. Hence `FlatList`
 * with a stable `keyExtractor`, a `useCallback` renderer, and `useMemo` around
 * the search so typing does not re-sort on an unrelated re-render.
 *
 * THE FILTER CHIPS are generated from `MOVEKIT_MUSCLES` and `MOVEKIT_EQUIPMENT`
 * — the unions in `src/features/movekit/types.ts` — rather than hand-listed, so
 * all 16 muscles and all 29 equipment types are always present and the screen
 * cannot drift out of step with the catalogue.
 */

import { useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { FlatList, ScrollView, View } from 'react-native';

import { MoveKitAttribution } from '../../../src/components/exercises/MoveKitAttribution';
import {
  Chip,
  EmptyState,
  Eyebrow,
  Input,
  ListRow,
  ScreenHeader,
  ScreenShell,
  Text,
} from '../../../src/components/ui';
import { MOVEKIT_COUNTS, moveKitExercises } from '../../../src/features/movekit/catalog';
import {
  countMoveKitEquipment,
  countMoveKitMuscles,
  searchMoveKit,
} from '../../../src/features/movekit/search';
import {
  MOVEKIT_EQUIPMENT,
  MOVEKIT_MUSCLES,
  type MoveKitEquipment,
  type MoveKitExercise,
  type MoveKitMuscle,
} from '../../../src/features/movekit/types';
import { space } from '../../../src/theme/tokens';

/** Toggles `value` in `list` without mutating it. */
function toggle<T>(list: readonly T[], value: T): T[] {
  return list.includes(value) ? list.filter((entry) => entry !== value) : [...list, value];
}

export default function ExerciseLibraryScreen() {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [muscles, setMuscles] = useState<readonly MoveKitMuscle[]>([]);
  const [equipment, setEquipment] = useState<readonly MoveKitEquipment[]>([]);

  const all = moveKitExercises();

  const results = useMemo(
    () => searchMoveKit(query, { muscles, equipment }, all),
    [query, muscles, equipment, all],
  );

  /*
   * Facet counts are computed from the results of the OTHER filters, so a chip
   * says how many exercises it would leave rather than how many exist overall.
   * A chip whose count is zero stays visible but disabled — removing it would
   * make the row jump about as the member types, and "Battle Ropes: none here"
   * is useful information.
   */
  const muscleCounts = useMemo(
    () => countMoveKitMuscles(searchMoveKit(query, { equipment }, all)),
    [query, equipment, all],
  );
  const equipmentCounts = useMemo(
    () => countMoveKitEquipment(searchMoveKit(query, { muscles }, all)),
    [query, muscles, all],
  );

  const openExercise = useCallback(
    (slug: string) => router.push(`/workout/library/${slug}`),
    [router],
  );

  const clearFilters = useCallback(() => {
    setQuery('');
    setMuscles([]);
    setEquipment([]);
  }, []);

  const renderItem = useCallback(
    ({ item }: { item: MoveKitExercise }) => (
      <ListRow
        title={item.name}
        subtitle={subtitleFor(item)}
        onPress={() => openExercise(item.slug)}
        accessibilityLabel={`${item.name}. ${subtitleFor(item)}`}
        accessibilityHint="Opens the 3D demonstration and coaching cues"
        testID={`library-row-${item.slug}`}
      />
    ),
    [openExercise],
  );

  const filtersActive = query.length > 0 || muscles.length > 0 || equipment.length > 0;

  return (
    <ScreenShell
      insideTabs
      scroll={false}
      testID="exercise-library"
      header={
        <ScreenHeader
          title="Exercise library"
          eyebrow={`${MOVEKIT_COUNTS.total} movements`}
          onBack={() => router.back()}
        />
      }
    >
      <FlatList
        testID="library-list"
        data={results}
        keyExtractor={keyExtractor}
        renderItem={renderItem}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: space['2xl'] }}
        ListHeaderComponent={
          <View style={{ gap: space.md, paddingBottom: space.md }}>
            <Input
              label="Search exercises"
              value={query}
              onChangeText={setQuery}
              placeholder="squat, db press, pull up…"
              autoCapitalize="none"
              returnKeyType="search"
              testID="library-search"
            />

            <FilterRow
              eyebrow="Primary muscle"
              testID="library-muscles"
              items={MOVEKIT_MUSCLES.map((muscle) => ({
                key: muscle,
                label: muscle,
                count: muscleCounts[muscle],
                selected: muscles.includes(muscle),
                onPress: () => setMuscles((current) => toggle(current, muscle)),
              }))}
            />

            <FilterRow
              eyebrow="Equipment"
              testID="library-equipment"
              items={MOVEKIT_EQUIPMENT.map((item) => ({
                key: item,
                label: item,
                count: equipmentCounts[item],
                selected: equipment.includes(item),
                onPress: () => setEquipment((current) => toggle(current, item)),
              }))}
            />

            <Text role="bodySm" tone="muted" testID="library-count">
              {results.length === all.length
                ? `All ${all.length} exercises`
                : `${results.length} of ${all.length} exercises`}
            </Text>
          </View>
        }
        ListEmptyComponent={
          <EmptyState
            icon="search"
            title="Nothing matches that"
            message="Try a shorter search, or clear a filter or two."
            actionLabel={filtersActive ? 'Clear filters' : undefined}
            onAction={filtersActive ? clearFilters : undefined}
            testID="library-empty"
          />
        }
        ListFooterComponent={
          results.length > 0 ? <MoveKitAttribution style={{ marginTop: space.lg }} /> : null
        }
      />
    </ScreenShell>
  );
}

const keyExtractor = (exercise: MoveKitExercise) => exercise.slug;

/** "Chest · Barbell, Bench" — the two facts that decide whether a member can do it. */
function subtitleFor(exercise: MoveKitExercise): string {
  const muscle = exercise.primaryMuscles.join(', ');
  const kit = exercise.equipment.join(', ');
  if (muscle && kit) return `${muscle} · ${kit}`;
  return muscle || kit || exercise.difficulty;
}

type FilterItem = {
  key: string;
  label: string;
  count: number;
  selected: boolean;
  onPress: () => void;
};

/**
 * One horizontally scrolling row of filter chips.
 *
 * `radiogroup` would be wrong here: these are independent toggles (Chest AND
 * Back), so each chip keeps `Chip`'s default checkbox role and the row is a
 * plain labelled group.
 */
function FilterRow({
  eyebrow,
  items,
  testID,
}: {
  eyebrow: string;
  items: readonly FilterItem[];
  testID: string;
}) {
  return (
    <View style={{ gap: space.sm }}>
      <Eyebrow>{eyebrow}</Eyebrow>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ gap: space.sm, paddingRight: space.lg }}
        testID={testID}
      >
        {items.map((item) => (
          <Chip
            key={item.key}
            label={item.count > 0 ? `${item.label} (${item.count})` : item.label}
            selected={item.selected}
            // A chip that would leave nothing is disabled rather than hidden,
            // so the row does not reflow while the member types.
            disabled={item.count === 0 && !item.selected}
            onPress={item.onPress}
            testID={`${testID}-${item.key}`}
          />
        ))}
      </ScrollView>
    </View>
  );
}
