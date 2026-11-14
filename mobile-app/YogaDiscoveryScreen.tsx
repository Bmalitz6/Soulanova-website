import React, { useState } from 'react';
import { SafeAreaView, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  CHAIR_YOGA_LEVELS,
  CHAIR_YOGA_PLAYBACK_AVAILABLE,
  levelProgressionCopy,
  movementName,
  type YogaLevelId,
} from './yogaMobileCatalog';

type Props = { onBack: () => void };
const TEAL = '#086B63';
const DARK = '#173238';
const MUTED = '#68827A';

export default function YogaDiscoveryScreen({ onBack }: Props) {
  const [selectedLevel, setSelectedLevel] = useState<YogaLevelId>('beginner');
  const [expandedWorkout, setExpandedWorkout] = useState<string | null>(null);
  const level = CHAIR_YOGA_LEVELS.find(item => item.id === selectedLevel) ?? CHAIR_YOGA_LEVELS[0];

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Back to programs" onPress={onBack} style={styles.back}>
          <Ionicons name="arrow-back" size={21} color={TEAL} />
          <Text style={styles.backText}>Programs</Text>
        </TouchableOpacity>
        <Text style={styles.eyebrow}>SOULANOVA YOGA</Text>
        <Text accessibilityRole="header" style={styles.title}>Chair Yoga with Miriam</Text>
        <Text style={styles.description}>Explore the approved 36-workout structure. Choose a level to browse workout emphasis and ordered movement lists.</Text>

        <View accessibilityRole="summary" style={styles.notice}>
          <Ionicons name="information-circle-outline" size={21} color={TEAL} />
          <Text style={styles.noticeText}>Video playback is not yet available. This is a discovery view; movement media remains under review.</Text>
        </View>

        <View accessibilityRole="tablist" style={styles.levelTabs}>
          {CHAIR_YOGA_LEVELS.map(item => (
            <TouchableOpacity
              key={item.id}
              accessibilityRole="tab"
              accessibilityState={{ selected: selectedLevel === item.id }}
              accessibilityLabel={`${item.name}, ${item.workouts.length} workouts`}
              onPress={() => { setSelectedLevel(item.id); setExpandedWorkout(null); }}
              style={[styles.levelTab, selectedLevel === item.id && styles.levelTabSelected]}
            >
              <Text style={[styles.levelTabText, selectedLevel === item.id && styles.levelTabTextSelected]}>{item.name}</Text>
              <Text style={[styles.levelCount, selectedLevel === item.id && styles.levelCountSelected]}>{item.workouts.length} workouts</Text>
            </TouchableOpacity>
          ))}
        </View>

        <View style={styles.levelSummary}>
          <Text style={styles.levelTitle}>{level.name}</Text>
          <Text style={styles.levelDescription}>{levelProgressionCopy(level.id)}</Text>
          <Text style={styles.levelDetail}>12 workouts · 12 ordered movements each</Text>
        </View>

        {level.workouts.map((workout, index) => {
          const expanded = expandedWorkout === workout.id;
          return (
            <TouchableOpacity
              key={workout.id}
              accessibilityRole="button"
              accessibilityState={{ expanded }}
              accessibilityLabel={`${index + 1}. ${workout.title}. 12 movements. ${expanded ? 'Hide' : 'Show'} movement order`}
              onPress={() => setExpandedWorkout(expanded ? null : workout.id)}
              style={styles.workoutCard}
            >
              <View style={styles.workoutHeading}>
                <View style={styles.number}><Text style={styles.numberText}>{String(index + 1).padStart(2, '0')}</Text></View>
                <View style={styles.workoutCopy}>
                  <Text style={styles.workoutTitle}>{workout.title}</Text>
                  <Text style={styles.workoutEmphasis}>{workout.emphasis}</Text>
                  <Text style={styles.workoutMeta}>12 movements · {level.loopCount} loops each · playback coming soon</Text>
                </View>
                <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={20} color={TEAL} />
              </View>
              {expanded && (
                <View style={styles.sequence}>
                  {workout.movementIds.map((movementId, movementIndex) => (
                    <View key={`${workout.id}:${movementIndex}:${movementId}`} style={styles.movementRow}>
                      <Text style={styles.movementNumber}>{String(movementIndex + 1).padStart(2, '0')}</Text>
                      <Text style={styles.movementName}>{movementName(movementId)}</Text>
                    </View>
                  ))}
                </View>
              )}
            </TouchableOpacity>
          );
        })}
        {!CHAIR_YOGA_PLAYBACK_AVAILABLE && <Text style={styles.footerNote}>Workout cards are for discovery only. Media and playback controls are intentionally unavailable.</Text>}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F7F8F5' },
  content: { flexGrow: 1, paddingHorizontal: 18, paddingTop: 12, paddingBottom: 36 },
  back: { minHeight: 48, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 8, marginBottom: 18 },
  backText: { color: TEAL, fontSize: 15, fontWeight: '700' },
  eyebrow: { color: TEAL, fontSize: 11, letterSpacing: 1.8, fontWeight: '800' },
  title: { color: DARK, fontSize: 27, lineHeight: 33, fontWeight: '800', marginTop: 7 },
  description: { color: MUTED, fontSize: 14, lineHeight: 21, marginTop: 8, marginBottom: 16 },
  notice: { flexDirection: 'row', alignItems: 'center', gap: 9, padding: 13, borderRadius: 14, backgroundColor: '#E8F2EE', marginBottom: 20 },
  noticeText: { flex: 1, color: DARK, fontSize: 13, lineHeight: 19, fontWeight: '600' },
  levelTabs: { flexDirection: 'row', gap: 7, marginBottom: 16 },
  levelTab: { flex: 1, minHeight: 70, borderRadius: 14, borderWidth: 1, borderColor: '#DFEAE4', backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  levelTabSelected: { backgroundColor: TEAL, borderColor: TEAL },
  levelTabText: { color: DARK, fontSize: 12, fontWeight: '800' },
  levelTabTextSelected: { color: '#FFFFFF' },
  levelCount: { color: MUTED, fontSize: 10, marginTop: 4 },
  levelCountSelected: { color: '#D9F0E9' },
  levelSummary: { marginBottom: 12, paddingHorizontal: 2 },
  levelTitle: { color: DARK, fontSize: 20, fontWeight: '800' },
  levelDescription: { color: TEAL, fontSize: 13, lineHeight: 19, marginTop: 3 },
  levelDetail: { color: MUTED, fontSize: 11, marginTop: 4 },
  workoutCard: { backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: '#E0E9E3', padding: 13, marginBottom: 10 },
  workoutHeading: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  number: { width: 36, height: 36, borderRadius: 12, backgroundColor: '#E8F2EE', alignItems: 'center', justifyContent: 'center' },
  numberText: { color: TEAL, fontWeight: '800', fontSize: 12 },
  workoutCopy: { flex: 1, gap: 3 },
  workoutTitle: { color: DARK, fontSize: 14, lineHeight: 19, fontWeight: '800' },
  workoutEmphasis: { color: MUTED, fontSize: 11, lineHeight: 16 },
  workoutMeta: { color: TEAL, fontSize: 10, lineHeight: 15, fontWeight: '700' },
  sequence: { marginTop: 12, borderTopWidth: 1, borderTopColor: '#E8EEEA', paddingTop: 6 },
  movementRow: { minHeight: 34, flexDirection: 'row', alignItems: 'center', gap: 10, borderBottomWidth: 1, borderBottomColor: '#F0F3F0' },
  movementNumber: { width: 24, color: TEAL, fontSize: 10, fontWeight: '800' },
  movementName: { flex: 1, color: DARK, fontSize: 12, lineHeight: 18 },
  footerNote: { color: MUTED, fontSize: 11, lineHeight: 16, textAlign: 'center', marginTop: 9, paddingHorizontal: 8 },
});
