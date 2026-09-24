import { useQuery } from '@tanstack/react-query';
import { ScrollView, View } from 'react-native';

import { friendlyErrorMessage } from '../friendlyError';
import { supabase } from '../../services/supabase/client';
import { useOptionalTheme } from '../../theme/ThemeProvider';
import { Banner, Button, Chip, FixedFooter, Heading, Input, Text } from '../ui';
import type { RemoveFlowState } from './reportFlow';

export type GroupOption = { id: string; name: string };

/**
 * Every group, for the admin to pick which one a member is being removed from.
 *
 * A report carries no group id (`moderation_reports` has none, and `content_ref`
 * is an opaque, client-supplied pointer that is "never trusted for authorization"
 * per the migration) -- so there is no way to derive the group from the report
 * itself, and this asks the admin to choose it. `groups` has no admin RPC, so
 * this reads it directly, the same kind of direct read
 * `src/features/community/api.ts#fetchGroups` already does. The RLS policy
 * (`groups_select_own_tenant`, 20260919152200) restricts SELECT to a group's
 * creator, its fellow members and anyone `can_join_group` admits -- and that
 * function has an unconditional `or public.is_admin()` arm (20260919152000), so
 * an admin reading this table sees every group, not just ones they belong to.
 */
export async function fetchGroupsForRemoval(): Promise<GroupOption[]> {
  const { data, error } = await supabase.from('groups').select('id, name').order('name');
  if (error) throw error;
  return ((data ?? []) as { id: string; name: string }[]).map((row) => ({ id: row.id, name: row.name }));
}

export type RemoveFromGroupPanelProps = {
  flow: Exclude<RemoveFlowState, { status: 'idle' }>;
  groupError: string | null;
  noteError: string | null;
  onChangeGroup: (groupId: string, groupName: string) => void;
  onChangeNote: (note: string) => void;
  onSubmit: () => void;
  onConfirm: () => void;
  onCancel: () => void;
};

/**
 * The remove-from-group action's confirmation flow, as a `FixedFooter` sheet.
 * Always confirms before calling `removeFromGroup` -- unlike the review action,
 * there is no resolution here that is "safe" the way `dismissed` is.
 */
export function RemoveFromGroupPanel({
  flow,
  groupError,
  noteError,
  onChangeGroup,
  onChangeNote,
  onSubmit,
  onConfirm,
  onCancel,
}: RemoveFromGroupPanelProps) {
  const { tokens } = useOptionalTheme();
  const saving = flow.status === 'saving';

  const groupsQuery = useQuery({
    queryKey: ['admin', 'moderation', 'groups'],
    queryFn: fetchGroupsForRemoval,
    enabled: flow.status === 'editing' || flow.status === 'error',
  });

  if (flow.status === 'done') {
    return (
      <FixedFooter testID="remove-panel-done">
        <Banner
          tone="success"
          title={
            flow.removed
              ? `${flow.memberName} was removed from ${flow.groupName}.`
              : `${flow.memberName} was already not in ${flow.groupName}. The action was recorded.`
          }
        />
      </FixedFooter>
    );
  }

  if (flow.status === 'confirming') {
    return (
      <FixedFooter testID="remove-panel-confirm">
        <View accessibilityViewIsModal style={{ gap: 12 }}>
          <Heading level={3}>{`Remove ${flow.memberName} from ${flow.groupName}?`}</Heading>
          <Text role="bodySm" tone="secondary">
            This ends their membership in that group right away and is recorded in the moderation audit.
          </Text>
          <Button
            testID="remove-confirm"
            label="Remove from group"
            variant="danger"
            onPress={onConfirm}
            disabled={saving}
            loading={saving}
            fullWidth
          />
          <Button testID="remove-cancel" label="Cancel" variant="ghost" onPress={onCancel} disabled={saving} fullWidth />
        </View>
      </FixedFooter>
    );
  }

  // 'editing' or 'error'
  const errorMessage = flow.status === 'error' ? flow.message : null;

  return (
    <FixedFooter testID="remove-panel">
      <View accessibilityViewIsModal style={{ gap: 12 }}>
        <Heading level={3}>{`Remove ${flow.memberName} from a group`}</Heading>

        {groupsQuery.isError ? (
          <Banner
            tone="danger"
            title={friendlyErrorMessage(groupsQuery.error, 'Could not load groups.')}
          />
        ) : groupsQuery.isLoading ? (
          // The live region has to be the View: `Text` deliberately exposes no
          // live-region prop -- see `src/components/progress/ReviewCard.tsx`.
          <View accessible accessibilityLiveRegion="polite">
            <Text role="bodySm" tone="muted">
              Loading groups…
            </Text>
          </View>
        ) : (groupsQuery.data ?? []).length === 0 ? (
          <Text role="bodySm" tone="muted">
            There are no groups to remove {flow.memberName} from.
          </Text>
        ) : (
          <ScrollView
            testID="remove-group-list"
            style={{ maxHeight: 160 }}
            accessibilityRole="radiogroup"
            accessibilityLabel="Choose a group"
          >
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: tokens.space.sm }}>
              {(groupsQuery.data ?? []).map((group) => (
                <Chip
                  key={group.id}
                  testID={`remove-group-${group.id}`}
                  label={group.name}
                  selectionRole="radio"
                  selected={flow.groupId === group.id}
                  onPress={() => onChangeGroup(group.id, group.name)}
                />
              ))}
            </View>
          </ScrollView>
        )}
        {groupError ? (
          <Text role="caption" tone="danger">
            {groupError}
          </Text>
        ) : null}

        <Input
          testID="remove-note"
          label="Note"
          value={flow.note}
          onChangeText={onChangeNote}
          placeholder="Optional -- visible in the moderation audit"
          error={noteError ?? undefined}
          multiline
        />

        {errorMessage ? <Banner tone="danger" title={errorMessage} /> : null}

        <Button testID="remove-submit" label="Continue" onPress={onSubmit} disabled={saving} loading={saving} fullWidth />
        <Button testID="remove-cancel" label="Cancel" variant="ghost" onPress={onCancel} disabled={saving} fullWidth />
      </View>
    </FixedFooter>
  );
}
