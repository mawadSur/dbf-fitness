import { useState } from 'react';
import { View } from 'react-native';

import type { MarkPaidResult } from '../../features/admin/types';
import { useOptionalTheme } from '../../theme/ThemeProvider';
import { Banner, Button, Card, Chip, Heading, Input, Text } from '../ui';
import {
  validateMarkPaidForm,
  type MarkPaidFormErrors,
  type MarkPaidFormValues,
  type MarkPaidSubmission,
} from './markPaidValidation';

export type MarkPaidFormProps = {
  memberName: string;
  /** The row's currently loaded period end — used for the backwards-date check and the hint. */
  currentPeriodEnd: string | null;
  saving: boolean;
  /** Already run through `adminErrorMessage`. */
  errorMessage?: string | null;
  /** Set once the RPC has actually succeeded; the form then shows the outcome, not the fields. */
  result?: MarkPaidResult | null;
  onSubmit: (value: MarkPaidSubmission) => void;
  onClose: () => void;
  testID?: string;
};

const EMPTY_VALUES: MarkPaidFormValues = {
  amount: '',
  currency: '',
  periodEnd: '',
  note: '',
  allowBackwards: false,
};

function currentPeriodEndHint(iso: string | null): string {
  if (!iso) return 'No payment on file yet.';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'No payment on file yet.';
  const when = date.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
  return `Currently paid through ${when}.`;
}

/**
 * Record an out-of-app payment (design system §5: inline, not a `Modal` — see
 * `DayDetailCard`'s reasoning, which applies just as much to a form with several
 * fields as to one line of text).
 *
 * Validates with the SAME rules `admin_mark_paid` enforces (`markPaidValidation`)
 * before ever calling `onSubmit`, so a bad value is a field-level error here
 * instead of a round trip; a server-side rejection (e.g. another admin changed
 * the row first) still arrives through `errorMessage`.
 */
export function MarkPaidForm({
  memberName,
  currentPeriodEnd,
  saving,
  errorMessage,
  result,
  onSubmit,
  onClose,
  testID = 'mark-paid-form',
}: MarkPaidFormProps) {
  const { tokens } = useOptionalTheme();
  const [values, setValues] = useState<MarkPaidFormValues>(EMPTY_VALUES);
  const [fieldErrors, setFieldErrors] = useState<MarkPaidFormErrors>({});

  if (result) {
    return (
      <Card testID={testID} tone="raised" style={{ gap: tokens.space.md }}>
        <Banner
          tone="success"
          title={result.applied ? `Payment recorded for ${memberName}.` : 'Already recorded'}
          message={
            result.applied
              ? 'The ledger and subscription were updated.'
              : 'This exact payment was already applied — no duplicate entry was made.'
          }
        />
        <Button testID={`${testID}-done`} label="Done" onPress={onClose} fullWidth />
      </Card>
    );
  }

  const set = (patch: Partial<MarkPaidFormValues>) => setValues((previous) => ({ ...previous, ...patch }));

  const submit = () => {
    const validation = validateMarkPaidForm(values, { currentPeriodEnd });
    if (!validation.ok) {
      setFieldErrors(validation.errors);
      return;
    }
    setFieldErrors({});
    onSubmit(validation.value);
  };

  return (
    <Card testID={testID} tone="raised" style={{ gap: tokens.space.md }}>
      <Heading level={3}>{`Mark ${memberName} paid`}</Heading>
      <Text role="bodySm" tone="muted">
        {currentPeriodEndHint(currentPeriodEnd)}
      </Text>

      {errorMessage ? <Banner tone="danger" title={errorMessage} /> : null}

      <Input
        testID={`${testID}-period-end`}
        label="Paid through"
        placeholder="YYYY-MM-DD"
        value={values.periodEnd}
        onChangeText={(text) => set({ periodEnd: text })}
        error={fieldErrors.periodEnd}
        helperText="e.g. 2026-10-21"
        keyboardType="numbers-and-punctuation"
        required
        disabled={saving}
      />
      <Chip
        testID={`${testID}-allow-backwards`}
        label="Allow an earlier date"
        selected={values.allowBackwards}
        selectionRole="checkbox"
        onPress={() => set({ allowBackwards: !values.allowBackwards })}
        disabled={saving}
      />
      <Input
        testID={`${testID}-amount`}
        label="Amount"
        placeholder="49.00"
        value={values.amount}
        onChangeText={(text) => set({ amount: text })}
        error={fieldErrors.amount}
        helperText="Optional, in the currency below."
        keyboardType="decimal-pad"
        disabled={saving}
      />
      <Input
        testID={`${testID}-currency`}
        label="Currency"
        placeholder="USD"
        value={values.currency}
        onChangeText={(text) => set({ currency: text.toUpperCase() })}
        error={fieldErrors.currency}
        helperText="Optional. Three letters, like USD."
        autoCapitalize="characters"
        disabled={saving}
      />
      <Input
        testID={`${testID}-note`}
        label="Note"
        placeholder="How this payment was taken"
        value={values.note}
        onChangeText={(text) => set({ note: text })}
        multiline
        disabled={saving}
      />

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: tokens.space.sm }}>
        <Button
          testID={`${testID}-submit`}
          label="Record payment"
          onPress={submit}
          loading={saving}
          disabled={saving}
        />
        <Button testID={`${testID}-close`} label="Close" variant="ghost" onPress={onClose} disabled={saving} />
      </View>
    </Card>
  );
}
