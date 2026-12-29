/**
 * The CC BY 4.0 attribution for MoveKit's exercise data.
 *
 * WHY THIS IS A COMPONENT AND NOT A COMMENT — MoveKit publishes the catalogue's
 * DATA (names, aliases, muscles, equipment, movement patterns, difficulty, and
 * the audited cues for licensed rows) under CC BY 4.0 with the attribution
 * "MoveKit, https://movekit.com". Attribution is a CONDITION of that licence,
 * not a courtesy: shipping the data without crediting it is simply using it
 * outside its terms. So the credit is rendered wherever the data is, and the
 * string itself is read from the generated payload's own `license` block
 * (`src/features/movekit/catalog.ts`) rather than retyped here — if MoveKit
 * changes the wording, re-running `npm run movekit:catalog` changes the app.
 *
 * WHAT IT DELIBERATELY DOES NOT CLAIM — the same licence covers data ONLY and
 * grants no rights to MoveKit's media. This credit therefore never implies the
 * clips are included; `src/features/movekit/media.ts` is where that boundary is
 * enforced, and the twelve clips DBF can play arrived under a separate purchase
 * licence through `movekit/import.mjs`.
 *
 * It is visually quiet on purpose — a caption at the foot of a list, not a
 * banner. The licence asks for credit, not for prominence.
 */

import { useCallback, useState } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

import { MOVEKIT_LICENSE } from '../../features/movekit/catalog';
import { useOptionalTheme } from '../../theme/ThemeProvider';
import { couldNotOpenMessage, openExternal } from '../legal/openExternal';
import { PressableBase } from '../ui/PressableBase';
import { Text } from '../ui/Typography';

export type MoveKitAttributionProps = {
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

export function MoveKitAttribution({ style, testID }: MoveKitAttributionProps) {
  const { tokens } = useOptionalTheme();
  const [failed, setFailed] = useState(false);

  const openLicense = useCallback(() => {
    // Never throws, and reports whether anything actually opened, so a device
    // with no browser shows the address instead of a dead tap.
    void openExternal(MOVEKIT_LICENSE.url).then((opened) => setFailed(!opened));
  }, []);

  return (
    <View testID={testID ?? 'movekit-attribution'} style={[{ gap: tokens.space.xs }, style]}>
      <Text role="caption" tone="muted">
        Exercise data by {MOVEKIT_LICENSE.attribution}, licensed under {MOVEKIT_LICENSE.name}.
      </Text>
      <PressableBase
        onPress={openLicense}
        accessibilityRole="link"
        accessibilityLabel={`Read the ${MOVEKIT_LICENSE.name} licence, opens in your browser`}
        testID="movekit-attribution-link"
        // Layout NEVER goes in a style callback — see `PressableBase`.
        style={{ alignSelf: 'flex-start', paddingVertical: tokens.space.xs }}
      >
        <Text role="caption" tone="brand">
          {MOVEKIT_LICENSE.url}
        </Text>
      </PressableBase>
      {failed ? (
        <Text role="caption" tone="warning" testID="movekit-attribution-failed">
          {couldNotOpenMessage(MOVEKIT_LICENSE.url)}
        </Text>
      ) : null}
    </View>
  );
}
