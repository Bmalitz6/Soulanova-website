import {colors,radii,typography,spacing,minimumTouch} from '../design/tokens';
import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
export type SoulGolfSection = 'nearby' | 'courses' | 'bag' | 'gps' | 'tee-times' | 'rounds' | 'stats';
export interface SoulGolfBetaEntryProps {
  syntheticOnly?: boolean;
  bagPersistenceVerified?: boolean;
  clubhouse?: React.ReactNode;
  memberVerified: boolean;
  privateBetaAvailable: boolean;
  onChoose: (section: SoulGolfSection) => void;
  onBack: () => void;
}
// Controlled panel: no auth client, storage, GPS watcher or provider call.
export function SoulGolfBetaEntry({ memberVerified, privateBetaAvailable, onChoose, onBack, syntheticOnly = false, clubhouse, bagPersistenceVerified = false }: SoulGolfBetaEntryProps) {
  const enabled = memberVerified && privateBetaAvailable;
  return <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
    <Pressable accessibilityRole="button" accessibilityLabel="Back to Soulanova programs" onPress={onBack} style={styles.back}><Text style={styles.link}>← Programs</Text></Pressable>
    <View style={styles.heading}>{!clubhouse&&<Text accessibilityRole="header" style={styles.title}>SoulGolf</Text>}<Text style={styles.badge}>BETA</Text></View>
    {!clubhouse&&<Text style={styles.intro}>Your next round, thoughtfully prepared.</Text>}
    <Text accessibilityRole="text" style={styles.notice}>{!memberVerified ? 'Sign in with your existing Soulanova membership.' : !privateBetaAvailable ? 'Private Beta connection is not available yet.' : 'Private development Beta. Course coverage and device accuracy remain under review.'}</Text>
    {clubhouse ?? <>{([{ key: 'courses', title: 'Course Explorer', detail: syntheticOnly ? 'Explore eighteen fictional holes. No real course downloads.' : 'Choose a course using the existing private explorer.' }, { key: 'bag', title: 'My Golf Bag', detail: bagPersistenceVerified ? 'Your clubs and measured carry distances are saved to your Soulanova account.' : syntheticOnly ? 'Demo clubs stay in this screen session only; no cloud save.' : 'Your clubs and measured carry distances, saved on this device.' }, { key: 'gps', title: syntheticOnly ? 'GPS Simulation' : 'On-course GPS', detail: syntheticOnly ? 'Fictional GPS states only. Live location is disabled.' : 'Foreground location for verified targets when available.' }] as const).map(item => <Pressable key={item.key} accessibilityRole="button" accessibilityLabel={item.title} accessibilityState={{ disabled: !enabled }} disabled={!enabled} onPress={() => { if (enabled) onChoose(item.key); }} style={[styles.card, !enabled && styles.disabled]}><Text style={styles.cardTitle}>{item.title}</Text><Text style={styles.detail}>{item.detail}</Text></Pressable>)}</>}
    <Text style={styles.detail}>{clubhouse?(bagPersistenceVerified?'STRACKA downloads and licensed caching are disabled. Your verified Golf Bag is saved to your Soulanova account.':'STRACKA downloads and licensed caching are disabled. Bag changes stay in this screen session; no cloud save.'):'Real course maps, paid course downloads and licensed offline caching are not enabled. Local bag storage is not encrypted cloud storage.'}</Text>
  </ScrollView>;
}
export function SoulGolfCanonicalPanel({ title, children, onBack, scrollContent = true, header, navigation, backLabel = 'Back to SoulGolf Beta', backText = '← SoulGolf · Beta', bottomNavigation }: { title: string; children: React.ReactNode; onBack: () => void; scrollContent?: boolean; header?: React.ReactNode; navigation?: React.ReactNode; backLabel?: string; backText?: string;bottomNavigation?:React.ReactNode }) {
  return <View style={styles.panel}>
    <View style={styles.toolbar}><Pressable accessibilityRole="button" accessibilityLabel={backLabel} onPress={onBack} style={styles.back}><Text style={styles.link}>{backText}</Text></Pressable>{navigation}</View>
    {header ?? <Text accessibilityRole="header" style={styles.cardTitle}>{title}</Text>}
    {scrollContent?<ScrollView testID="soulgolf-panel-scroll" style={styles.panelScroll} contentContainerStyle={styles.panelContent} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" nestedScrollEnabled>{children}</ScrollView>:<View style={styles.panelScroll}>{children}</View>}
    {bottomNavigation}
  </View>;
}
const styles = StyleSheet.create({ page: { padding: spacing.lg, paddingBottom: 40, gap: spacing.md, backgroundColor: colors.canvas }, panelScroll: { flex: 1, minHeight: 0 }, panelContent: { paddingBottom: 48, gap: 12 }, toolbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 4, flexWrap: 'wrap' }, panel: { flex: 1, padding: spacing.sm, gap: spacing.xs, backgroundColor: colors.canvas }, heading: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 12 }, title: { fontSize: 32, fontWeight: '700', color: '#173238' }, badge: { color: colors.teal, fontWeight: '700', backgroundColor: '#E1EEE9', padding: 8, borderRadius: 12 }, intro: { fontSize: 18, color: '#173238' }, notice: { fontSize: 16, lineHeight: 24, color: '#173238' }, back: { minHeight: minimumTouch, justifyContent: 'center', alignSelf: 'flex-start', paddingHorizontal: 8 }, link: { color: colors.teal, fontSize: 12, fontWeight: '600' }, card: { padding: 20, minHeight: 96, borderRadius: radii.card, backgroundColor: colors.surface, gap: 8 }, cardTitle: { fontSize: 20, color: '#173238', fontWeight: '600' }, detail: { ...typography.body, color: colors.muted }, disabled: { opacity: 0.65 } });
