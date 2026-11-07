import React, { useCallback, useSyncExternalStore } from 'react';
import { Alert, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { VideoAirPlayButton, type VideoPlayer } from 'expo-video';
import { getVideoOutputStatus, supportsAirPlay } from './videoOutputCapabilities';

const TEAL = '#086B63';
const MUTED = '#71827B';

/** iOS AirPlay routing and system Screen Mirroring help for any Expo Video player. */
export default function VideoOutputControls({ player }: { player: VideoPlayer }) {
  const subscribe = useCallback((onChange: () => void) => {
    if (!supportsAirPlay(Platform.OS)) return () => undefined;
    const subscription = player.addListener('isExternalPlaybackActiveChange', onChange);
    return () => subscription.remove();
  }, [player]);
  const getSnapshot = useCallback(() => player.isExternalPlaybackActive, [player]);
  const externalPlaybackActive = useSyncExternalStore(subscribe, getSnapshot, () => false);

  if (!supportsAirPlay(Platform.OS)) return null;

  return (
    <View style={styles.row}>
      <VideoAirPlayButton
        accessibilityRole="button"
        accessibilityLabel="Choose an AirPlay video receiver"
        accessibilityHint="Select an available Apple TV or AirPlay-compatible television."
        tint={TEAL}
        activeTint={TEAL}
        prioritizeVideoDevices
        style={styles.airPlayButton}
      />
      <Text style={styles.outputStatus}>{getVideoOutputStatus(externalPlaybackActive)}</Text>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel="Screen Mirroring instructions"
        onPress={() => Alert.alert(
          'Mirror your iPhone screen',
          'Open Control Center by swiping down from the upper-right corner, tap Screen Mirroring, then choose your Apple TV or compatible television. iOS starts and stops system-wide mirroring; Soulanova cannot start it for you.'
        )}
        activeOpacity={0.75}
        style={styles.helpButton}
      >
        <Ionicons name="help-circle-outline" size={17} color={MUTED} />
        <Text style={styles.helpText}>Screen Mirroring</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 44, flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, paddingVertical: 4 },
  airPlayButton: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center' },
  outputStatus: { color: TEAL, fontSize: 10, lineHeight: 15, fontWeight: '700', flexShrink: 1 },
  helpButton: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 5, marginLeft: 'auto' },
  helpText: { color: MUTED, fontSize: 9, fontWeight: '700' },
});
