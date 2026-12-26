import React, { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { colors, minimumTouch, radii, spacing, typography } from '../design/tokens';
import type { Club } from './canonical/src/domain/types';
import type { FieldRound } from './fieldRound';
import type { GolfFixReader } from './satellite/useHoleGPS';
import { recoverWatchShots, shotHistoryAvailable, updateShotHistory, useShotHistory } from './shotHistory';
import {
  clubShotStatistics, completeTrackedShot, finishGpsShot, parseShotValue, shotClubs,
  shotDescription, simulatorShot, startGpsShot, type ShotLog, type ShotRecord,
} from './shotTracking';

const wedgeLabels: Readonly<Record<string, string>> = {
  'pitching wedge': 'PW', 'gap wedge': 'GW', 'approach wedge': 'AW', 'sand wedge': 'SW', 'lob wedge': 'LW',
};

function Action({ title, accessibilityLabel, onPress, disabled = false, selected = false, quiet = false, compact = false }: {
  title: string; accessibilityLabel?: string; onPress: () => void;
  disabled?: boolean; selected?: boolean; quiet?: boolean; compact?: boolean;
}) {
  const filled = selected || !quiet;
  return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} accessibilityState={{ disabled, selected }} disabled={disabled}
    onPress={onPress} style={[styles.action, compact && styles.compactAction, filled ? styles.filled : styles.quiet, disabled && styles.disabled]}>
    <Text numberOfLines={compact ? 2 : undefined} style={[styles.actionText, compact && styles.compactActionText, { color: filled ? colors.onDark : colors.forest }]}>{title}</Text>
  </Pressable>;
}

export function ShotTracker({ round, hole, readFix, bag, memberScope, isCurrent, onClose }: {
  round: FieldRound; hole: number; readFix?: GolfFixReader; bag?: readonly Club[];
  memberScope: string; isCurrent: () => boolean; onClose: () => void;
}) {
  const {width, fontScale} = useWindowDimensions();
  const clubColumnWidth = fontScale >= 1.6 ? '50%' : width < 360 || fontScale > 1.15 ? '33.33%' : '25%';
  const clubs = shotClubs(bag);
  const [clubId, setClubId] = useState(clubs[0].id);
  const [mode, setMode] = useState<'gps' | 'simulator'>('gps');
  const [distanceType, setDistanceType] = useState<'simulator-total' | 'simulator-carry'>('simulator-total');
  const [distance, setDistance] = useState('');
  const [speed, setSpeed] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [recent, setRecent] = useState<ShotLog | null>(null);
  const inFlight = useRef(false);
  const controller = useRef<AbortController | null>(null);
  const history = useShotHistory(memberScope, isCurrent, true);
  const log = recent && (!history.log || recent.revision > history.log.revision) ? recent : history.log;
  const pending = log?.pending.find(item => item.roundId === round.id);
  const club = clubs.find(item => item.id === clubId) ?? clubs[0];
  const shots = log?.records.filter(item => item.roundId === round.id && item.hole === hole) ?? [];
  const identity = { memberScope, isCurrent };

  useEffect(() => () => { controller.current?.abort(); }, []);
  useEffect(() => {
    if (!shotHistoryAvailable || !isCurrent()) return;
    void recoverWatchShots({ memberScope, isCurrent }, round.id).then(history.refresh).catch(() => {});
  }, [memberScope, round.id, isCurrent, history.refresh]);
  const perform = async (operation: () => Promise<ShotLog>, message: string) => {
    if (inFlight.current || !isCurrent()) return;
    inFlight.current = true; setBusy(true); setError(''); setNotice('');
    try {
      const saved = await operation();
      if (isCurrent()) { setRecent(saved); setNotice(message); void history.refresh(); }
    } catch (cause) {
      if (isCurrent()) setError(cause instanceof Error ? cause.message : 'The shot could not be saved. Try again.');
    } finally { inFlight.current = false; setBusy(false); controller.current = null; }
  };
  const getFix = async () => {
    if (!readFix) throw Error('Live GPS is unavailable on this screen. You can record a simulator shot.');
    const request = new AbortController(); controller.current = request;
    const result = await readFix(request.signal);
    if (request.signal.aborted || !isCurrent()) throw Error('Your active round changed.');
    return result;
  };
  const markStart = () => void perform(async () => {
    const start = startGpsShot(round.id, hole, club, await getFix());
    return updateShotHistory(identity, current => {
      if (current.pending.some(item => item.roundId === round.id)) throw Error('A shot is already marked. Finish or discard it first.');
      return { ...current, pending: [...current.pending, start] };
    });
  }, 'Starting position saved. Hit your shot, then return to this panel at the ball.');
  const finish = () => void perform(async () => {
    if (!pending || pending.hole !== hole) throw Error('Return to the hole where you marked the shot.');
    const measuredSpeed = parseShotValue(speed, 'club speed in mph', 1, 200);
    const record = finishGpsShot(pending, await getFix(), measuredSpeed);
    const saved = await updateShotHistory(identity, current => {
      if (!current.pending.some(item => item.id === pending.id)) throw Error('The marked shot changed. Reopen shot tracking.');
      return completeTrackedShot(current, record);
    });
    setSpeed('');
    return saved;
  }, 'Shot saved. Club averages have been updated.');
  const discard = () => void perform(() => updateShotHistory(identity, current => ({
    ...current, pending: current.pending.filter(item => item.id !== pending?.id),
  })), 'Marked position discarded.');
  const recordSimulator = () => void perform(async () => {
    const yards = parseShotValue(distance, 'distance in yards', 0.1, 800);
    const mph = parseShotValue(speed, 'club speed in mph', 1, 200);
    const record = simulatorShot(round.id, hole, club, distanceType, yards, mph);
    const saved = await updateShotHistory(identity, current => completeTrackedShot(current, record));
    setDistance(''); setSpeed('');
    return saved;
  }, 'Simulator measurement saved.');

  const disabled = busy || !log || !isCurrent();
  return <Modal visible animationType="slide" onRequestClose={onClose}>
    <SafeAreaView style={styles.screen}>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" onPress={onClose} disabled={busy} style={styles.close}>
          <Text style={styles.actionText}>‹ Back</Text>
        </Pressable>
        <Text style={styles.wordmark}>SOULGOLF</Text>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        <View style={styles.trackHeading}>
          <Text style={styles.context}>{round.courseName} · Hole {hole}</Text>
          <Text accessibilityRole="header" style={styles.title}>Track a shot</Text>
        </View>
        {pending ? <View style={[styles.card, styles.trackerCard]}>
          <Text style={styles.trackerSection}>{pending.club.name} · Hole {pending.hole}</Text>
          <Text style={styles.body}>{pending.hole === hole ? 'Start saved. Mark the ball’s resting position.' : 'Return to the marked hole to finish this shot, or discard it below.'}</Text>
          {pending.hole === hole && <><Text style={styles.label}>Club speed (mph, optional)</Text>
            <TextInput accessibilityLabel="Measured club speed in miles per hour" style={styles.input}
              keyboardType="decimal-pad" value={speed} onChangeText={setSpeed} placeholder="Launch monitor reading"/>
            <Action title={busy ? 'Getting location…' : 'Mark ball position'} onPress={finish} disabled={disabled || !readFix}/></>}
          <Action title="Discard marked shot" onPress={discard} disabled={disabled} quiet compact/>
        </View> : <View style={[styles.card, styles.trackerCard]}>
          <Text style={styles.trackerSection}>Club</Text>
          <View style={styles.clubGrid}>
            {clubs.map(item => <View key={item.id} style={[styles.clubCell, {width: clubColumnWidth}]}>
              <Action title={wedgeLabels[item.name.toLowerCase()] ?? item.name} accessibilityLabel={item.name}
                onPress={() => setClubId(item.id)} selected={item.id === club.id} quiet compact disabled={disabled}/>
            </View>)}
          </View>
          <Text style={styles.trackerSection}>Measurement</Text>
          <View style={styles.optionPair}>
            <View style={styles.option}><Action title="Outdoor GPS" onPress={() => setMode('gps')} selected={mode === 'gps'} quiet compact disabled={disabled}/></View>
            <View style={styles.option}><Action title="Simulator" onPress={() => setMode('simulator')} selected={mode === 'simulator'} quiet compact disabled={disabled}/></View>
          </View>
          {mode === 'gps' ? <>
            <Text style={styles.body}>Mark where you hit, then mark where the ball stops.</Text>
            <Action title={busy ? 'Getting location…' : 'Mark shot start'} onPress={markStart} disabled={disabled || !readFix}/>
            {!readFix && <Text style={styles.body}>Live GPS is unavailable from this screen.</Text>}
          </> : <>
            <View style={styles.optionPair}>
              <View style={styles.option}><Action title="Total distance" onPress={() => setDistanceType('simulator-total')} selected={distanceType === 'simulator-total'} quiet compact disabled={disabled}/></View>
              <View style={styles.option}><Action title="Carry distance" onPress={() => setDistanceType('simulator-carry')} selected={distanceType === 'simulator-carry'} quiet compact disabled={disabled}/></View>
            </View>
            <Text style={styles.label}>Distance (yards, optional)</Text>
            <TextInput accessibilityLabel="Simulator distance in yards" style={styles.input} keyboardType="decimal-pad"
              placeholder="e.g. 175" value={distance} onChangeText={setDistance}/>
            <Text style={styles.label}>Club speed (mph, optional)</Text>
            <TextInput accessibilityLabel="Simulator club speed in miles per hour" style={styles.input}
              keyboardType="decimal-pad" placeholder="e.g. 95" value={speed} onChangeText={setSpeed}/>
            <Text style={styles.body}>Save a distance, club speed, or both.</Text>
            <Action title={busy ? 'Saving…' : 'Save simulator shot'} onPress={recordSimulator} disabled={disabled}/>
          </>}
        </View>}
        {!!(error || history.error) && <Text accessibilityRole="alert" style={styles.error}>{error || history.error}</Text>}
        {!!notice && <Text accessibilityLiveRegion="polite" style={styles.notice}>{notice}</Text>}
        {!log && !history.error && <Text style={styles.body}>Opening your shot history…</Text>}
        {shots.length > 0 && <View style={styles.card}>
          <Text style={styles.section}>Shots this hole</Text>
          {[...shots].reverse().map(record => <View key={record.id} style={styles.historyRow}>
            <Text style={styles.actionText}>{record.club.name}</Text>
            <Text style={styles.body}>{shotDescription(record)}</Text>
          </View>)}
        </View>}
      </ScrollView>
    </SafeAreaView>
  </Modal>;
}

export function ClubShotStats({ records }: { records: readonly ShotRecord[] }) {
  const stats = clubShotStatistics(records);
  return <View style={styles.card}>
    <Text accessibilityRole="header" style={styles.section}>Club performance</Text>
    {!stats.length && <Text style={styles.body}>Tracked shots and simulator readings will appear here.</Text>}
    {stats.map(row => <View key={row.club.id} style={styles.historyRow}>
      <Text style={styles.actionText}>{row.club.name}</Text>
      {row.gps.count > 0 && <Text style={styles.body}>Outdoor GPS · {row.gps.average} yd avg · {row.gps.count} shots</Text>}
      {row.simulatorTotal.count > 0 && <Text style={styles.body}>Simulator total · {row.simulatorTotal.average} yd avg · {row.simulatorTotal.count} shots</Text>}
      {row.simulatorCarry.count > 0 && <Text style={styles.body}>Simulator carry · {row.simulatorCarry.average} yd avg · {row.simulatorCarry.count} shots</Text>}
      {row.measuredSpeed.count > 0 && <Text style={styles.body}>Recorded club speed · {row.measuredSpeed.average} mph avg · {row.measuredSpeed.count} readings</Text>}
      {row.estimatedSpeed.count > 0 && <Text style={styles.body}>Experimental Watch speed · {row.estimatedSpeed.average} mph avg · {row.estimatedSpeed.count} estimates</Text>}
      {row.calibrationSamples > 0 && <Text style={styles.body}>Watch calibration · {row.calibrationSamples} reference swings</Text>}
    </View>)}
    <Text style={styles.body}>Shot measurements are saved on this iPhone. Paired Watch measurements sync when the devices can communicate.</Text>
  </View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.canvas },
  header: { paddingHorizontal: spacing.lg, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  close: { minHeight: minimumTouch, justifyContent: 'center' },
  wordmark: { ...typography.eyebrow, color: colors.teal },
  content: { padding: spacing.md, gap: spacing.md },
  trackHeading: { gap: spacing.xs },
  context: { ...typography.caption, color: colors.muted },
  title: { ...typography.section, color: colors.forest },
  trackerCard: { padding: spacing.md },
  trackerSection: { ...typography.action, color: colors.forest },
  section: { ...typography.section, color: colors.forest },
  card: { padding: spacing.lg, borderRadius: radii.card, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, gap: spacing.sm },
  body: { ...typography.body, color: colors.muted },
  label: { ...typography.caption, color: colors.forest },
  input: { minHeight: minimumTouch, borderColor: colors.controlBorder, borderWidth: 1, borderRadius: radii.control,
    paddingHorizontal: spacing.md, color: colors.ink, backgroundColor: colors.canvas },
  clubGrid: { flexDirection: 'row', flexWrap: 'wrap', marginRight: -spacing.xs },
  clubCell: { paddingRight: spacing.xs, paddingBottom: spacing.xs },
  optionPair: { flexDirection: 'row', gap: spacing.xs },
  option: { flex: 1 },
  compactAction: { paddingHorizontal: spacing.xs, paddingVertical: spacing.xs },
  compactActionText: { ...typography.caption, fontWeight: '700' },
  action: { minHeight: minimumTouch, justifyContent: 'center', alignItems: 'center', paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radii.control },
  actionText: { ...typography.action, color: colors.forest, textAlign: 'center' },
  filled: { backgroundColor: colors.forest },
  quiet: { backgroundColor: colors.mist, borderColor: colors.line, borderWidth: 1 },
  disabled: { opacity: 0.55 },
  historyRow: { paddingVertical: spacing.sm, borderTopWidth: 1, borderTopColor: colors.line, gap: spacing.xs, alignItems: 'flex-start' },
  error: { ...typography.body, color: colors.error },
  notice: { ...typography.body, color: colors.teal },
});
