import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Avatar } from '../src/components/coaching/Avatar';
import { ErrorBlock } from '../src/components/coaching/StateBlock';
import { friendlyErrorMessage } from '../src/components/friendlyError';
import {
  Banner,
  Button,
  Card,
  EmptyState,
  ListSkeleton,
  ScreenHeader,
  ScreenShell,
  Text,
} from '../src/components/ui';
import {
  BLOCKED_PEOPLE_QUERY_KEY,
  fetchMyBlocks,
  unblockUser,
  type BlockedPerson,
} from '../src/features/community/api';

/**
 * Profile -> Blocked people.
 *
 * Apple guideline 1.2 asks for a way to block abusive users; a block nobody can undo is a trap,
 * so this lists the member's own blocks (names via `list_my_blocks`) with an Unblock on each.
 * The blocked person is never told about either action.
 */
export default function BlockedPeopleScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const blocks = useQuery({ queryKey: BLOCKED_PEOPLE_QUERY_KEY, queryFn: fetchMyBlocks });
  const [pendingId, setPendingId] = useState<string | null>(null);

  const unblock = useMutation({
    mutationFn: (person: BlockedPerson) => unblockUser(person.id),
    onMutate: (person) => setPendingId(person.id),
    onSuccess: (_data, person) => {
      // Drop the row at once rather than waiting for the refetch to round-trip.
      queryClient.setQueryData<BlockedPerson[]>(BLOCKED_PEOPLE_QUERY_KEY, (previous) =>
        previous?.filter((row) => row.id !== person.id)
      );
      void queryClient.invalidateQueries({ queryKey: ['community'] });
    },
    onSettled: () => setPendingId(null),
  });

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/profile');
  };

  const header = <ScreenHeader eyebrow="Privacy" title="Blocked people" onBack={goBack} />;

  return (
    <ScreenShell
      header={header}
      testID="blocked-people"
      refreshing={blocks.isRefetching}
      onRefresh={() => void blocks.refetch()}
      contentStyle={{ gap: 16 }}
    >
      <Text tone="secondary">
        People you block can no longer see you in group rosters, and you no longer see them. They
        are not told when you block or unblock them.
      </Text>

      {unblock.isError ? (
        <Banner
          tone="danger"
          title="Could not unblock"
          message={friendlyErrorMessage(unblock.error, 'Please try again.')}
          testID="blocked-people-unblock-error"
        />
      ) : null}

      {blocks.isLoading ? (
        <ListSkeleton label="Loading blocked people" />
      ) : blocks.isError ? (
        <ErrorBlock message="Could not load the people you blocked." onRetry={() => blocks.refetch()} />
      ) : !blocks.data || blocks.data.length === 0 ? (
        <EmptyState
          icon="shield"
          title="No one is blocked"
          message="If you block someone from a group roster, they will appear here."
          testID="blocked-people-empty"
        />
      ) : (
        <View style={{ gap: 8 }} testID="blocked-people-list">
          {blocks.data.map((person) => (
            <Card key={person.id} testID={`blocked-${person.id}`}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <Avatar name={person.fullName} size="sm" />
                <Text style={{ flex: 1 }} numberOfLines={2}>
                  {person.fullName}
                </Text>
                <Button
                  label="Unblock"
                  variant="secondary"
                  size="sm"
                  accessibilityLabel={`Unblock ${person.fullName}`}
                  loading={pendingId === person.id}
                  disabled={pendingId !== null}
                  onPress={() => unblock.mutate(person)}
                  testID={`unblock-${person.id}`}
                />
              </View>
            </Card>
          ))}
        </View>
      )}
    </ScreenShell>
  );
}
