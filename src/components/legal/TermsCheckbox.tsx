import type { ReactNode } from 'react';
import { Platform, Pressable, View } from 'react-native';

import { MINIMUM_AGE, PRIVACY_URL, TERMS_URL } from '../../config/legal';
// `useOptionalTheme`, not `useTheme`: this is a shared component that also renders on the
// unauthenticated sign-up screen and in unit tests, which mount outside the provider.
import { useOptionalTheme } from '../../theme/ThemeProvider';
import { Text } from '../ui';
import { LegalTextLink } from './LegalTextLink';

/** The box glyph itself. The row around it is what carries the 44 pt target. */
const BOX_SIZE = 24;

/**
 * The 44 pt target's geometry, hoisted out of the pressed callback. A function-form style that
 * returns layout keys re-runs layout on every press rather than just repainting, which
 * `pressableSourceGuard` fails the build over. Only `opacity` stays dynamic.
 *
 * The negative margins let the 44 pt target overhang the 24 pt box without pushing the
 * sentence beside it out of alignment.
 */
const TARGET_LAYOUT = {
  width: 44,
  height: 44,
  marginLeft: -10,
  marginTop: -10,
  alignItems: 'center',
  justifyContent: 'center',
} as const;

type AttestationRowProps = {
  checked: boolean;
  onChange: (next: boolean) => void;
  showError: boolean;
  accessibilityLabel: string;
  errorText: string;
  testID: string;
  /** The sentence beside the box (may contain links). */
  children: ReactNode;
};

/**
 * One required tick-box row: the box, its sentence and its inline error. Shared by the terms
 * agreement and the age attestation so the two can never drift apart in size, colour or
 * accessibility semantics.
 */
function AttestationRow({
  checked,
  onChange,
  showError,
  accessibilityLabel,
  errorText,
  testID,
  children,
}: AttestationRowProps) {
  const { colors } = useOptionalTheme();
  const borderColor =
    showError && !checked ? colors.danger : checked ? colors.brand : colors.borderStrong;

  return (
    <View style={{ gap: 4 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
        <Pressable
          onPress={() => onChange(!checked)}
          accessibilityRole="checkbox"
          accessibilityState={{ checked }}
          accessibilityLabel={accessibilityLabel}
          hitSlop={10}
          android_ripple={
            Platform.OS === 'android' ? { color: 'rgba(5,150,105,0.18)', borderless: true } : undefined
          }
          style={({ pressed }) => [TARGET_LAYOUT, { opacity: pressed ? 0.7 : 1 }]}
          testID={testID}
        >
          <View
            style={{
              width: BOX_SIZE,
              height: BOX_SIZE,
              borderRadius: 6,
              borderWidth: 2,
              borderColor,
              backgroundColor: checked ? colors.brand : 'transparent',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {/* The icon set has no bare tick, so the checkmark is two rotated bars — no new
                dependency and it scales with the box. */}
            {checked ? (
              <View
                style={{
                  width: 12,
                  height: 6,
                  borderLeftWidth: 2,
                  borderBottomWidth: 2,
                  borderColor: colors.onCta,
                  transform: [{ rotate: '-45deg' }],
                  marginTop: -3,
                }}
              />
            ) : null}
          </View>
        </Pressable>

        {/* The sentence wraps around any links; `flex: 1` keeps it inside the screen at
            360 pt and at 200% font scale instead of pushing the links off the edge. */}
        <View
          style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', rowGap: 2 }}
        >
          {children}
        </View>
      </View>

      {showError && !checked ? (
        <Text role="bodySm" tone="danger" testID={`${testID}-error`}>
          {errorText}
        </Text>
      ) : null}
    </View>
  );
}

export type TermsCheckboxProps = {
  checked: boolean;
  onChange: (next: boolean) => void;
  /** Turns the row red once the user has tried to submit without agreeing. */
  showError?: boolean;
  testID?: string;
};

/**
 * The required "I agree" control on sign-up.
 *
 * Apple guideline 1.2 expects an app with user-generated content to have every user AGREE to
 * terms that forbid objectionable content — a passive "by signing up you accept" line is the
 * usual reason this is cited. So the box starts unchecked, the submit button stays disabled
 * until it is ticked, and the acceptance is recorded server-side by `accept_terms`.
 *
 * The two document links are separate `LegalTextLink` pressables rather than tappable spans
 * inside the sentence: nested tappable text does not get its own accessibility node on
 * Android, and a reviewer who cannot open the terms from the sign-up screen files a rejection.
 */
export function TermsCheckbox({
  checked,
  onChange,
  showError = false,
  testID = 'terms-checkbox',
}: TermsCheckboxProps) {
  return (
    <AttestationRow
      checked={checked}
      onChange={onChange}
      showError={showError}
      accessibilityLabel="I agree to the Terms of Service and Privacy Policy"
      errorText="Please agree to the Terms of Service and Privacy Policy to continue."
      testID={testID}
    >
      <Text role="bodySm" tone="secondary">
        I agree to the{' '}
      </Text>
      <LegalTextLink
        label="Terms of Service"
        url={TERMS_URL}
        target="the terms of service"
        testID={`${testID}-terms-link`}
      />
      <Text role="bodySm" tone="secondary">
        {' '}
        and{' '}
      </Text>
      <LegalTextLink
        label="Privacy Policy"
        url={PRIVACY_URL}
        target="the privacy policy"
        testID={`${testID}-privacy-link`}
      />
    </AttestationRow>
  );
}

/** The exact sentence of the age attestation, shared with tests and the review notes. */
export const AGE_ATTESTATION_LABEL = `I am ${MINIMUM_AGE} or older`;

/**
 * The required minimum-age attestation, rendered directly under {@link TermsCheckbox}.
 *
 * An explicit tick rather than a date-of-birth field on purpose: DBF does not need a birth date
 * for anything else, and collecting one would be new personal data to declare in both store
 * privacy forms. The tick is recorded as part of the same `accept_terms(TERMS_VERSION)` call —
 * the terms at that version state the minimum age, so accepting them IS the attestation, and
 * the sign-up button and TermsGate both refuse to proceed until BOTH boxes are ticked.
 */
export function AgeCheckbox({
  checked,
  onChange,
  showError = false,
  testID = 'age-checkbox',
}: TermsCheckboxProps) {
  return (
    <AttestationRow
      checked={checked}
      onChange={onChange}
      showError={showError}
      accessibilityLabel={AGE_ATTESTATION_LABEL}
      errorText={`You must be ${MINIMUM_AGE} or older to use DBF Fitness.`}
      testID={testID}
    >
      <Text role="bodySm" tone="secondary">
        {AGE_ATTESTATION_LABEL}
      </Text>
    </AttestationRow>
  );
}
