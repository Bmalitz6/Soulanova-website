import React, {useRef, useState} from 'react';
import {AppState, NativeModules, Platform, Pressable, Text, View} from 'react-native';
import {colors, minimumTouch, radii, typography} from '../../design/tokens';
import {fairwayMapperActiveHoleThumbnail} from '../fairwaymapper/layout';
import {garminHoleMapPayload} from '../garminHoleMapPayload';
import {fairwayMapperWatchThumbnail} from '../memberCourseV2HoleProjection';
import type {OwnerExportLayout} from './ownerExportLayout';

type MapPayload = NonNullable<ReturnType<typeof garminHoleMapPayload>>;
const garmin = Platform.OS === 'ios' ? NativeModules.SoulGolfGarmin as {
  select(member: string): Promise<void>;
  send(member: string, payload: MapPayload): Promise<void>;
} | undefined : undefined;

export function GarminHoleControls({member, currentMember, sessionCurrent, courseId, hole, layout}: {
  member: string;
  currentMember: () => string | null | undefined;
  sessionCurrent: () => boolean;
  courseId: string;
  hole: number;
  layout: OwnerExportLayout | null;
}) {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const pending = useRef(false);
  if (!garmin) return null;
  const client = garmin;

  async function run(action: 'select' | 'send') {
    if (pending.current || AppState.currentState !== 'active' || currentMember() !== member || !sessionCurrent()) return;
    pending.current = true;
    setBusy(true);
    setStatus('');
    try {
      if (action === 'select') {
        await client.select(member);
        setStatus('Choose your fēnix 5S or fēnix 5S Plus in Garmin Connect, then return here to send the hole.');
        return;
      }
      const thumbnail = layout?.verifiedPublicId === courseId
        ? fairwayMapperActiveHoleThumbnail(layout, courseId, hole, layout.expiresAt)
        : undefined;
      const payload = garminHoleMapPayload(fairwayMapperWatchThumbnail(thumbnail, courseId, hole), {
        courseId, holeNumber: hole,
      });
      if (!payload) {
        setStatus('A Garmin map is unavailable for this hole.');
        return;
      }
      await client.send(member, payload);
      setStatus('Hole map sent. Check SoulGolf on your Garmin.');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Garmin connection unavailable.');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return <View style={{gap: 4}}>
    <View style={{flexDirection: 'row', flexWrap: 'wrap', gap: 8}}>
      {(['select', 'send'] as const).map(action =>
        <Pressable key={action} onPress={() => void run(action)} disabled={busy} accessibilityRole="button"
          accessibilityState={{disabled: busy}}
          style={{minHeight: minimumTouch, justifyContent: 'center', paddingHorizontal: 10,
            borderRadius: radii.control, borderWidth: 1, borderColor: colors.teal, opacity: busy ? 0.5 : 1}}>
          <Text style={{...typography.body, color: colors.teal}}>
            {action === 'select' ? 'Choose Garmin' : 'Send hole to Garmin'}
          </Text>
        </Pressable>,
      )}
    </View>
    <Text accessibilityLiveRegion="polite" style={{...typography.caption, color: colors.muted}}>
      {status || 'Install SoulGolf from Connect IQ on your fēnix 5S or fēnix 5S Plus.'}
    </Text>
  </View>;
}
