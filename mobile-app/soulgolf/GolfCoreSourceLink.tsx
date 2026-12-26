import React from 'react';
import {Linking, Text} from 'react-native';
import {colors, typography} from '../design/tokens';
import {golfCoreAttribution, validGolfCoreSourceURL} from './golfCoreCredit';

export function GolfCoreSourceLink({sourceURL, onDark = false}: {sourceURL?: string; onDark?: boolean}) {
  if (!validGolfCoreSourceURL(sourceURL)) return null;
  return <Text accessibilityRole="link" accessibilityLabel="Scorecard by GolfCore, open original course page"
    onPress={() => { void Linking.openURL(sourceURL).catch(() => {}); }}
    style={{...typography.caption, color: onDark ? colors.onDark : colors.forest, textDecorationLine: 'underline'}}>
    Scorecard by {golfCoreAttribution}
  </Text>;
}
