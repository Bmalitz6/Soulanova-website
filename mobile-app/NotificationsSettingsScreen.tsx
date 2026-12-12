import { premiumStyles } from './design/styles';
import React, { useEffect, useState } from 'react';
import { Alert, Linking, ScrollView, StyleSheet, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  DEFAULT_REMINDER_PREFERENCES,
  isValidReminderTime,
  normalizeReminderPreferences,
  type ReminderCategory,
  type ReminderPreferences,
  type TimedReminder,
} from './notificationRemindersCore';
import { getReminderPermissionState, getReminderPreferences, reconcileMemberReminders, requestReminderPermission, saveReminderPreferences } from './notificationReminders';

const TEAL = '#086B63';
const INK = '#173238';
const MUTED = '#71827B';
const DAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const CATEGORY_COPY: Record<'strength' | 'soulwalk' | 'meditation' | 'motivation', { title: string; note: string }> = {
  strength: { title: 'SoulStrength', note: 'Choose your workout days and a time that suits you.' },
  soulwalk: { title: 'SoulWalk', note: 'A gentle nudge for the days you choose.' },
  meditation: { title: 'Meditation', note: 'Choose days and a quiet moment for practice.' },
  motivation: { title: 'Daily encouragement', note: 'An optional, friendly daily message.' },
};

function timeDisplay(value: string) {
  const [hour, minute] = value.split(':').map(Number);
  const suffix = hour >= 12 ? 'PM' : 'AM';
  const hour12 = hour % 12 || 12;
  return `${hour12}:${String(minute).padStart(2, '0')} ${suffix}`;
}

function timeInput(value: string, onChange: (value: string) => void, onBlur: () => void, label: string) {
  return <TextInput accessibilityLabel={label} value={value} onChangeText={onChange} onBlur={onBlur} keyboardType="numbers-and-punctuation" placeholder="HH:MM (24-hour)" maxLength={5} style={styles.timeInput} />;
}

export default function NotificationsSettingsScreen({ memberId, onBack }: { memberId: string | null; onBack: () => void }) {
  const [preferences, setPreferences] = useState<ReminderPreferences>(normalizeReminderPreferences(DEFAULT_REMINDER_PREFERENCES));
  const [timeDrafts, setTimeDrafts] = useState<Record<string, string>>({});
  const [loaded, setLoaded] = useState(false);
  const [permission, setPermission] = useState<'granted' | 'denied' | 'undetermined'>('undetermined');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const permissionState = await getReminderPermissionState().catch(() => 'undetermined' as const);
      if (alive) setPermission(permissionState);
      if (memberId) {
        const value = await getReminderPreferences(memberId).catch(() => normalizeReminderPreferences(DEFAULT_REMINDER_PREFERENCES));
        if (!alive) return;
        setPreferences(value);
        setTimeDrafts({
          strength: value.strength.time, soulwalk: value.soulwalk.time, meditation: value.meditation.time,
          motivation: value.motivation.time, breakfast: value.breakfast.time, lunch: value.lunch.time,
          dinner: value.dinner.time, quietStart: value.quietHours.start, quietEnd: value.quietHours.end,
        });
      }
      if (alive) setLoaded(true);
    })();
    return () => { alive = false; };
  }, [memberId]);

  useEffect(() => {
    if (memberId && loaded) void reconcileMemberReminders(memberId).catch(() => undefined);
  }, [loaded, memberId]);

  async function commit(next: ReminderPreferences) {
    if (!memberId) return;
    const previous = preferences;
    setBusy(true);
    try {
      await saveReminderPreferences(memberId, next);
      setPreferences(next);
      await reconcileMemberReminders(memberId);
    } catch {
      await saveReminderPreferences(memberId, previous).catch(() => undefined);
      await reconcileMemberReminders(memberId).catch(() => undefined);
      Alert.alert('Reminders could not be updated', 'Your previous reminder schedule remains in place. Please try again.');
      setPreferences(previous);
    } finally { setBusy(false); }
  }

  async function enableCategory(category: ReminderCategory, enabled: boolean) {
    if (!memberId) {
      Alert.alert('Sign in to save reminders', 'Reminder preferences are stored privately for each signed-in member.');
      return;
    }
    if (enabled) {
      const granted = await requestReminderPermission();
      const status = await getReminderPermissionState().catch(() => 'denied' as const);
      setPermission(status);
      if (!granted) {
        Alert.alert('Notifications are off', 'Allow Soulanova notifications in iPhone Settings to turn this reminder on.');
        return;
      }
    }
    const next = normalizeReminderPreferences(preferences);
    if (category === 'achievements') next.achievements.enabled = enabled;
    else next[category].enabled = enabled;
    await commit(next);
  }

  async function commitTimeDraft(key: string, category: Exclude<ReminderCategory, 'achievements'> | 'quietStart' | 'quietEnd') {
    const value = timeDrafts[key] ?? '';
    if (!isValidReminderTime(value)) {
      Alert.alert('Check the time', 'Enter a 24-hour time between 00:00 and 23:59.');
      setTimeDrafts(old => ({ ...old, [key]: key === 'quietStart' ? preferences.quietHours.start : key === 'quietEnd' ? preferences.quietHours.end : preferences[category as Exclude<ReminderCategory, 'achievements'>].time }));
      return;
    }
    const next = normalizeReminderPreferences(preferences);
    if (category === 'quietStart') next.quietHours.start = value;
    else if (category === 'quietEnd') next.quietHours.end = value;
    else next[category].time = value;
    await commit(next);
  }

  async function toggleQuietHours(enabled: boolean) {
    if (!memberId) return;
    const next = normalizeReminderPreferences(preferences);
    next.quietHours.enabled = enabled;
    await commit(next);
  }

  async function toggleDay(category: 'strength' | 'soulwalk' | 'meditation', day: number) {
    const next = normalizeReminderPreferences(preferences);
    const selected = next[category].days;
    next[category].days = selected.includes(day) ? selected.filter(item => item !== day) : [...selected, day].sort();
    await commit(next);
  }

  function timedCard(category: Exclude<ReminderCategory, 'achievements' | 'breakfast' | 'lunch' | 'dinner'>) {
    const setting = preferences[category] as TimedReminder;
    const copy = CATEGORY_COPY[category];
    return <View key={category} style={styles.card}>
      <View style={styles.row}>
        <View style={styles.rowText}><Text style={styles.cardTitle}>{copy.title}</Text><Text style={styles.cardNote}>{copy.note}</Text></View>
        <Switch accessibilityLabel={`${copy.title} reminders`} value={setting.enabled} onValueChange={value => void enableCategory(category, value)} disabled={busy} trackColor={{ true: TEAL }} />
      </View>
      {setting.enabled && <>
        <Text style={styles.fieldLabel}>Reminder time · {timeDisplay(setting.time)}</Text>
        {timeInput(timeDrafts[category] ?? setting.time, value => setTimeDrafts(old => ({ ...old, [category]: value })), () => void commitTimeDraft(category, category), `${copy.title} reminder time (24-hour)`)}
        {category !== 'motivation' && <>
          <Text style={styles.fieldLabel}>Days</Text>
          <View style={styles.days}>{DAYS.map((label, index) => <TouchableOpacity key={index} accessibilityRole="checkbox" accessibilityLabel={`${['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'][index]}`} accessibilityState={{ checked: setting.days.includes(index) }} onPress={() => void toggleDay(category, index)} style={[styles.day, setting.days.includes(index) && styles.daySelected]}><Text style={[styles.dayLabel, setting.days.includes(index) && styles.dayLabelSelected]}>{label}</Text></TouchableOpacity>)}</View>
        </>}
      </>}
    </View>;
  }

  function mealCard(category: 'breakfast' | 'lunch' | 'dinner', label: string, suggested: string) {
    const setting = preferences[category];
    return <View key={category} style={styles.mealCard}>
      <View style={styles.row}><View style={styles.rowText}><Text style={styles.cardTitle}>{label}</Text><Text style={styles.cardNote}>Suggested {timeDisplay(suggested)} · gentle meal logging reminder</Text></View><Switch accessibilityLabel={`${label} meal reminder`} value={setting.enabled} onValueChange={value => void enableCategory(category, value)} disabled={busy} trackColor={{ true: TEAL }} /></View>
      {setting.enabled && <>{timeInput(timeDrafts[category] ?? setting.time, value => setTimeDrafts(old => ({ ...old, [category]: value })), () => void commitTimeDraft(category, category), `${label} reminder time (24-hour)`)}<Text style={styles.hint}>Uses your local SoulFuel diary and local calendar day.</Text></>}
    </View>;
  }

  if (!loaded) return <View style={styles.root}><Text style={styles.note}>Loading reminder settings…</Text></View>;
  return <ScrollView style={styles.root} contentContainerStyle={styles.content}>
    <TouchableOpacity accessibilityRole="button" onPress={onBack} style={styles.back}><Ionicons name="chevron-back" size={20} color={TEAL} /><Text style={styles.backText}>Account</Text></TouchableOpacity>
    <Text style={styles.eyebrow}>YOUR ROUTINE, YOUR CHOICE</Text>
    <Text style={styles.title}>Notifications & Reminders</Text>
    <Text style={styles.intro}>Choose the reminders that feel helpful. Everything starts off, and you can change your choices anytime.</Text>
    {!memberId ? <View style={styles.notice}><Text style={styles.cardTitle}>Sign in to set reminders</Text><Text style={styles.cardNote}>Preferences are saved privately for each member on this device.</Text></View> : null}
    <View style={styles.permission}><Ionicons name={permission === 'granted' ? 'notifications' : 'notifications-off-outline'} size={19} color={TEAL} /><Text style={styles.permissionText}>{permission === 'granted' ? 'iPhone notifications are allowed.' : permission === 'denied' ? 'Notifications are currently blocked by iPhone settings.' : 'iPhone permission is requested only when you enable a reminder.'}</Text>{permission === 'denied' && <TouchableOpacity onPress={() => void Linking.openSettings()}><Text style={styles.settingsLink}>Settings</Text></TouchableOpacity>}</View>
    <Text style={styles.section}>Movement & mindfulness</Text>
    {timedCard('strength')}{timedCard('soulwalk')}{timedCard('meditation')}
    <View style={styles.card}><View style={styles.row}><View style={styles.rowText}><Text style={styles.cardTitle}>Achievements</Text><Text style={styles.cardNote}>A brief note when you complete a workout milestone.</Text></View><Switch accessibilityLabel="Achievement notifications" value={preferences.achievements.enabled} onValueChange={value => void enableCategory('achievements', value)} disabled={busy} trackColor={{ true: TEAL }} /></View></View>
    {timedCard('motivation')}
    <Text style={styles.section}>SoulFuel meal reminders</Text>
    <Text style={styles.sectionNote}>Independent reminders; log meals whenever it works for you.</Text>
    {mealCard('breakfast', 'Breakfast', '08:30')}{mealCard('lunch', 'Lunch', '13:00')}{mealCard('dinner', 'Dinner', '19:00')}
    <View style={styles.card}>
      <View style={styles.row}><View style={styles.rowText}><Text style={styles.cardTitle}>Quiet hours</Text><Text style={styles.cardNote}>Move reminders that fall in this window to its end.</Text></View><Switch accessibilityLabel="Quiet hours" value={preferences.quietHours.enabled} onValueChange={value => void toggleQuietHours(value)} disabled={busy} trackColor={{ true: TEAL }} /></View>
      {preferences.quietHours.enabled && <View style={styles.quietRow}><View style={{ flex: 1 }}><Text style={styles.fieldLabel}>Start (24-hour)</Text>{timeInput(timeDrafts.quietStart ?? preferences.quietHours.start, value => setTimeDrafts(old => ({ ...old, quietStart: value })), () => void commitTimeDraft('quietStart', 'quietStart'), 'Quiet hours start time')}</View><View style={{ flex: 1 }}><Text style={styles.fieldLabel}>End (24-hour)</Text>{timeInput(timeDrafts.quietEnd ?? preferences.quietHours.end, value => setTimeDrafts(old => ({ ...old, quietEnd: value })), () => void commitTimeDraft('quietEnd', 'quietEnd'), 'Quiet hours end time')}</View></View>}
    </View>
    <Text style={styles.footer}>To keep notifications manageable, Soulanova schedules up to five reminders per local day. Apple Watch follows iPhone notification forwarding; Soulanova does not schedule a second Watch alert. Local reminders stay on this device and are not synced to a server.</Text>
  </ScrollView>;
}

const styles = StyleSheet.create(premiumStyles({
  root: { flex: 1, backgroundColor: '#F7F8F5' }, content: { padding: 20, paddingTop: 58, paddingBottom: 42 },
  back: { flexDirection: 'row', alignItems: 'center', gap: 3, marginBottom: 25 }, backText: { fontSize: 15, color: TEAL, fontWeight: '700' },
  eyebrow: { fontSize: 10, letterSpacing: 1.8, fontWeight: '800', color: TEAL }, title: { color: INK, fontWeight: '800', fontSize: 29, marginTop: 8 }, intro: { fontSize: 14, lineHeight: 21, color: MUTED, marginTop: 8, marginBottom: 13 },
  permission: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 12, backgroundColor: '#E8F2ED', padding: 12, marginVertical: 8 }, permissionText: { color: INK, fontSize: 12, flex: 1 }, settingsLink: { color: TEAL, fontWeight: '800' },
  section: { fontSize: 19, color: INK, fontWeight: '800', marginTop: 20, marginBottom: 10 }, sectionNote: { color: MUTED, fontSize: 13, marginTop: -5, marginBottom: 10 },
  card: { backgroundColor: 'white', borderColor: '#DFEAE4', borderWidth: 1, padding: 15, borderRadius: 16, marginBottom: 10 }, mealCard: { backgroundColor: 'white', borderColor: '#DFEAE4', borderWidth: 1, padding: 14, borderRadius: 15, marginBottom: 9 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 }, rowText: { flex: 1 }, cardTitle: { color: INK, fontSize: 15, fontWeight: '800' }, cardNote: { color: MUTED, fontSize: 12, lineHeight: 17, marginTop: 3 },
  fieldLabel: { color: INK, fontSize: 12, fontWeight: '700', marginTop: 12, marginBottom: 7 }, timeInput: { borderWidth: 1, borderColor: '#DCE7E1', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, color: INK, width: '100%', maxWidth: 150, backgroundColor: '#FBFCFA' },
  days: { flexDirection: 'row', flexWrap:'wrap', gap:6, marginTop:4 }, day: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22, backgroundColor: '#EFF3F0' }, daySelected: { backgroundColor: TEAL }, dayLabel: { color: MUTED, fontSize: 12, fontWeight: '800' }, dayLabelSelected: { color: 'white' },
  hint: { color: MUTED, fontSize: 11, marginTop: 5 }, quietRow: { flexDirection: 'row', gap: 10 }, notice: { padding: 15, borderRadius: 14, backgroundColor: '#FFF7E8', marginVertical: 9 }, footer: { color: MUTED, fontSize: 11, lineHeight: 17, marginTop: 13 }, note: { color: MUTED, padding: 20 },
},{"title":"title","intro":"body","back":"back","backText":"backLabel","card":"surface","mealCard":"surface","section":"section","cardTitle":"secondaryText","cardNote":"caption","timeInput":"input","footer":"caption"}));
