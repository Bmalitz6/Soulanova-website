import React, { useState } from 'react';
import { SafeAreaView, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {StatusPill} from './design/ProgramHero';
import {YogaStudioHero} from './design/YogaStudioHero';
import {colors,radii,typography} from './design/tokens';
import {displayFont} from './design/styles';
import {
  CHAIR_YOGA_LEVELS,
  CHAIR_YOGA_PLAYBACK_AVAILABLE,
  levelProgressionCopy,
  movementName,
  type YogaLevelId,
} from './yogaMobileCatalog';

type Props = { onBack: () => void; onOpenChairYoga?: () => void; isSignedIn?: boolean; onSignIn?: () => void };
const TEAL = colors.teal;
const DARK = colors.ink;
const MUTED = colors.muted;
const levelVisual={beginner:{color:colors.teal,icon:'leaf-outline'},intermediate:{color:colors.blue,icon:'layers-outline'},advanced:{color:colors.plum,icon:'sparkles-outline'}} as const;

export default function YogaDiscoveryScreen({ onBack, onOpenChairYoga, isSignedIn = true, onSignIn }: Props) {
  const [selectedLevel, setSelectedLevel] = useState<YogaLevelId>('beginner');
  const [expandedWorkout, setExpandedWorkout] = useState<string | null>(null);
  const visual=levelVisual[selectedLevel];
  const level = CHAIR_YOGA_LEVELS.find(item => item.id === selectedLevel) ?? CHAIR_YOGA_LEVELS[0];

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Back to programs" onPress={onBack} style={styles.back}>
          <Ionicons name="arrow-back" size={21} color={TEAL} />
          <Text style={styles.backText}>Programs</Text>
        </TouchableOpacity>
        <YogaStudioHero title="Chair Yoga with Miriam" eyebrow="SOULANOVA · FIND YOUR EVERYDAY EASE" description="36 thoughtful workouts. Find your pace, one movement at a time."/>
        {!isSignedIn ? <View accessibilityRole="summary" style={styles.signInPrompt}><View style={styles.signInCopy}><Text style={styles.signInTitle}>Your movement journey</Text><Text style={styles.signInBody}>Sign in to access your Soulanova member programs. Videos are not yet available in this discovery preview.</Text></View>{onSignIn?<TouchableOpacity accessibilityRole="button" accessibilityLabel="Sign in to your Soulanova account" onPress={onSignIn} style={styles.signInButton}><Text style={styles.signInButtonText}>Sign in</Text></TouchableOpacity>:null}</View> : null}
        {onOpenChairYoga ? <TouchableOpacity accessibilityRole="button" onPress={onOpenChairYoga} style={styles.previewEntry}><Text style={styles.previewEntryText}>Open Chair Yoga preview</Text><Ionicons name="chevron-forward" size={18} color={TEAL}/></TouchableOpacity> : <StatusPill label="Videos coming soon · explore the movements"/>}

        <View accessibilityRole="tablist" style={styles.levelTabs}>
          {CHAIR_YOGA_LEVELS.map(item => (
            <TouchableOpacity
              key={item.id}
              accessibilityRole="tab"
              accessibilityState={{ selected: selectedLevel === item.id }}
              accessibilityLabel={`${item.name}, ${item.workouts.length} workouts`}
              onPress={() => { setSelectedLevel(item.id); setExpandedWorkout(null); }}
              style={[styles.levelTab, selectedLevel === item.id && {borderColor:levelVisual[item.id].color,backgroundColor:colors.mist}]}
            >
              <Ionicons name={levelVisual[item.id].icon} size={19} color={levelVisual[item.id].color}/>
              <Text style={[styles.levelTabText,{color:levelVisual[item.id].color}]}>{item.name}</Text>
              <Text style={styles.levelCount}>{item.workouts.length} workouts</Text>
            </TouchableOpacity>
          ))}
        </View>

        <View style={styles.levelSummary}>
          <View style={styles.levelHeading}><View style={[styles.levelMark,{backgroundColor:visual.color}]}/><Text style={styles.levelTitle}>{level.name}</Text></View>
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
              style={[styles.workoutCard,{borderLeftColor:visual.color},expanded&&styles.workoutExpanded]}
            >
              <View style={styles.workoutHeading}>
                <View style={[styles.number,{backgroundColor:colors.mist}]}><Text style={[styles.numberText,{color:visual.color}]}>{String(index + 1).padStart(2, '0')}</Text></View>
                <View style={styles.workoutCopy}>
                  <Text style={styles.workoutTitle}>{workout.title}</Text>
                  <Text style={styles.workoutEmphasis}>{workout.emphasis}</Text>
                  <Text style={styles.workoutMeta}>12 movements · {level.loopCount} loops each</Text>
                </View>
                <View style={styles.expandIcon}><Ionicons name={expanded ? 'remove' : 'add'} size={18} color={visual.color}/></View>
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
        {!CHAIR_YOGA_PLAYBACK_AVAILABLE && !onOpenChairYoga && <Text style={styles.footerNote}>Discovery only. Videos are not yet available.</Text>}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F7F8F5' },
  content: { flexGrow: 1, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 36 },
  back: { minHeight: 48, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 8, marginBottom: 10 },
  backText: { color: TEAL, fontSize: 15, fontWeight: '700' },
  eyebrow: { color: TEAL, fontSize: 11, letterSpacing: 1.8, fontWeight: '800' },
  title: { color: DARK, fontSize: 23, lineHeight: 29, fontWeight: '800', marginTop: 7 },
  description: { color: MUTED, fontSize: 14, lineHeight: 21, marginTop: 6, marginBottom: 12 },
  notice: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingVertical: 8, paddingHorizontal: 10, borderRadius: 12, backgroundColor: '#E8F2EE', marginBottom: 12 },
  noticeText: { flex: 1, color: DARK, fontSize: 13, lineHeight: 19, fontWeight: '600' },
  previewEntry: { minHeight: 44, paddingHorizontal: 13, borderRadius: 13, borderWidth: 1, borderColor: '#C5A568', backgroundColor: '#FFFEFA', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  previewEntryText: { color: '#123D32', fontSize: 13, fontWeight: '700' },
  signInPrompt: { borderWidth: 1, borderColor: '#D9E7E1', borderRadius: 14, backgroundColor: '#FFFFFF', padding: 14, gap: 12, marginBottom: 8 },
  signInCopy: { gap: 4 },
  signInTitle: { color: '#173238', fontSize: 15, fontWeight: '700' },
  signInBody: { color: '#607B74', fontSize: 13, lineHeight: 19 },
  signInButton: { minHeight: 44, alignSelf: 'flex-start', backgroundColor: '#086B63', borderRadius: 12, paddingHorizontal: 16, justifyContent: 'center' },
  signInButtonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  levelTabs: { flexDirection: 'row', gap: 7, marginBottom: 20 },
  levelTab: { flex: 1, minHeight: 68, gap:4, paddingVertical:10, borderRadius: radii.control, borderWidth: 1, borderColor: '#DFEAE4', backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  levelTabSelected: { backgroundColor: TEAL, borderColor: TEAL },
  levelTabText: { color: DARK, fontSize: 12, fontWeight: '700',textAlign:'center',maxWidth:'100%',flexShrink:1 },
  levelTabTextSelected: { color: '#FFFFFF' },
  levelCount: { color: MUTED, fontSize: 10, marginTop: 4 },
  levelCountSelected: { color: '#D9F0E9' },
  levelSummary: { marginBottom: 12, paddingHorizontal: 2 },
  levelHeading:{flexDirection:'row',gap:8,alignItems:'center'},levelMark:{width:4,height:21,borderRadius:2},levelTitle: { color: DARK, fontFamily:displayFont,fontSize:23,lineHeight:29,fontWeight:'500' },
  levelDescription: { color: TEAL, fontSize: 13, lineHeight: 19, marginTop: 3 },
  levelDetail: { color: MUTED, fontSize: 11, marginTop: 4 },
  workoutCard: { backgroundColor: '#FFFFFF', borderRadius:radii.card,borderWidth:1,borderLeftWidth:3,borderColor:colors.line,padding:14,marginBottom:10 },
  workoutExpanded:{backgroundColor:'#FFFEFA'},expandIcon:{width:28,height:28,borderRadius:14,backgroundColor:colors.mist,alignItems:'center',justifyContent:'center'},workoutHeading: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  number: { width: 30, height: 30, borderRadius: 12, backgroundColor: '#E8F2EE', alignItems: 'center', justifyContent: 'center' },
  numberText: { color: TEAL, fontWeight: '800', fontSize: 12 },
  workoutCopy: { flex: 1, gap: 3 },
  workoutTitle: { color: DARK, fontSize:15,lineHeight:21,fontWeight:'600' },
  workoutEmphasis: { color: MUTED, ...typography.caption },
  workoutMeta: { color: TEAL, fontSize: 10, lineHeight: 15, fontWeight: '700' },
  sequence: { marginTop:14,padding:12,borderRadius:radii.control,backgroundColor:colors.mist },
  movementRow: { minHeight:40, flexDirection: 'row', alignItems: 'center', gap: 10, borderBottomWidth: 1, borderBottomColor:colors.line },
  movementNumber: { width: 24, color: TEAL, fontSize: 10, fontWeight: '800' },
  movementName: { flex: 1, color: DARK, fontSize:13,lineHeight:20,paddingVertical:7 },
  footerNote: { color: MUTED, fontSize: 11, lineHeight: 16, textAlign: 'center', marginTop: 9, paddingHorizontal: 8 },
});
