import {ProgramHeader} from './PlatformBuildInfo';
import { premiumStyles } from './design/styles';
import React, { useEffect, useRef, useState } from 'react';
import {
  Image,
  ImageBackground,
  Alert,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { VideoView, useVideoPlayer } from 'expo-video';
import {PlaybackProgress, ProgramPlaybackControls} from './ProgramPlaybackControls';
import VideoOutputControls from './VideoOutputControls';
import { usePauseWorkoutOnAppExit } from './workoutAppLifecycle';
import { useVideoPlaybackStall } from './useVideoPlaybackStall';
import { SOULSTRENGTH_EXERCISES, type StrengthExercise } from './strengthLibrary';
import GuidedStrengthWorkout from './GuidedStrengthWorkout';
import { getStrengthWorkouts, type StrengthLevel, type StrengthWorkoutPlan } from './strengthWorkouts';
import { getRecommendedStrengthWorkout, type StrengthWorkoutHistory } from './strengthWorkoutHistory';
import { loadMemberStrengthWorkoutHistory, syncPendingStrengthWorkoutCompletions, type StrengthSyncClient } from './strengthWorkoutSync';
import { supabase, supabaseProjectUrl } from './supabase';
import { SOULSTRENGTH_LEVEL_THUMBNAILS, SOULSTRENGTH_WORKOUT_THUMBNAILS } from './strengthWorkoutThumbnails';

const TEAL = '#086B63';
const INK = '#173238';
const MUTED = '#71827B';
const BG = '#F7F8F5';
const GROUP_ORDER = ['Chest', 'Shoulders', 'Back & Shoulders', 'Arms', 'Core', 'Lower Body'] as const;
const LEVEL_DETAILS = {
  Beginner: { thumbnail: 'beginner', note: 'Build a steady foundation', label: 'BEGINNER' },
  Intermediate: { thumbnail: 'intermediate', note: 'Build balance and strength', label: 'INTERMEDIATE' },
  Advanced: { thumbnail: 'advanced', note: 'Train strength and control', label: 'ADVANCED' },
} as const;

export default function SoulStrengthScreen({ onBack, userId = null }: { onBack: () => void; userId?: string | null }) {
  const [selected, setSelected] = useState<StrengthExercise | null>(null);
  const [selectedLevel, setSelectedLevel] = useState<StrengthLevel | null>(null);
  const [selectedPlan, setSelectedPlan] = useState<{ plan: StrengthWorkoutPlan; entry: 'play' | 'setup' } | null>(null);
  const [historyState, setHistoryState] = useState<{ userId: string | null; history: StrengthWorkoutHistory }>({ userId: null, history: {} });
  const [historyReadFailedFor, setHistoryReadFailedFor] = useState<string | null>(null);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const workoutHistory = historyState.userId === userId && historyReadFailedFor !== userId ? historyState.history : {};

  useEffect(() => {
    let current = true;
    if (!userId) {
      return () => { current = false; };
    }
    const refreshHistory = async () => {
      try {
        const syncClient = supabase as unknown as StrengthSyncClient | null;
        await syncPendingStrengthWorkoutCompletions(AsyncStorage, userId, syncClient, supabaseProjectUrl);
        const { history } = await loadMemberStrengthWorkoutHistory(AsyncStorage, userId, syncClient, supabaseProjectUrl);
        if (current) {
          setHistoryState({ userId, history });
          setHistoryReadFailedFor(null);
        }
      } catch (error) {
        if (!current) return;
        console.warn('SoulStrength workout history read failed for the current member.', error);
        setHistoryReadFailedFor(userId);
        Alert.alert('Workout history unavailable', 'Saved progress could not be read from this iPhone. It has not been cleared; close and reopen SoulStrength to try again.');
      }
    };
    void refreshHistory();
    const retry = setInterval(() => { void refreshHistory(); }, 30000);
    return () => { current = false; clearInterval(retry); };
  }, [selectedPlan, userId]);

  if (selectedPlan) return <GuidedStrengthWorkout key={selectedPlan.plan.id} plan={selectedPlan.plan} startImmediately={selectedPlan.entry === 'play'} userId={userId} onBack={() => setSelectedPlan(null)} />;

  if (selected) {
    return <StrengthExerciseDetail key={selected.id} exercise={selected} onBack={() => setSelected(null)} />;
  }

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="dark-content" />
      <View style={{paddingHorizontal:16}}><Header onBack={selectedLevel ? () => setSelectedLevel(null) : libraryOpen ? () => setLibraryOpen(false) : onBack} backLabel={selectedLevel ? 'Workout Levels' : libraryOpen ? 'SoulStrength' : 'Programs'} /></View>
      <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        {!libraryOpen ? (
          selectedLevel ? (
            <>
              <View style={styles.sectionIntro}>
                <Text style={styles.eyebrow}>SOULSTRENGTH · {selectedLevel.toUpperCase()}</Text>
                <Text style={styles.title}>{selectedLevel} Workouts</Text>
                <Text style={styles.subtitle}>Choose from 12 guided routines built around controlled strength movements.</Text>
              </View>
              {(() => {
                const plans = getStrengthWorkouts(selectedLevel);
                const historyUnavailable = historyReadFailedFor !== null && historyReadFailedFor === userId;
                const recommended = historyUnavailable ? null : getRecommendedStrengthWorkout(plans, workoutHistory);
                return plans.map((plan, index) => {
                  const completedCount = workoutHistory[plan.id]?.completedCount ?? 0;
                  const featuredExercise = SOULSTRENGTH_EXERCISES.find(exercise => exercise.id === plan.thumbnailExerciseId);
                  return (
                    <View key={plan.id} style={styles.planCard}>
                      <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Play ${plan.title}, featuring ${featuredExercise?.name ?? 'a strength exercise'}, ${plan.estimatedMinutes} minutes, ${plan.exercises.length} exercises`} onPress={() => setSelectedPlan({ plan, entry: 'play' })} activeOpacity={0.82}>
                        <View style={styles.planCardTop}>
                          <View style={styles.planNumber}><Text style={styles.planNumberText}>{String(index + 1).padStart(2, '0')}</Text></View>
                          <View style={styles.workoutOptionCopy}>
                            <Text style={styles.workoutOptionTitle}>{plan.title}</Text>
                            <Text style={styles.workoutOptionSubtitle}>{plan.estimatedMinutes} min · {plan.exercises.length} movements</Text>
                          </View>
                          <View style={styles.thumbnailFrame}>
                            <Image source={SOULSTRENGTH_WORKOUT_THUMBNAILS[plan.thumbnailExerciseId]} resizeMode="cover" style={styles.workoutThumbnail} accessibilityIgnoresInvertColors />
                            <View pointerEvents="none" style={styles.thumbnailChevron}><Ionicons name="play" size={12} color={INK} /></View>
                          </View>
                        </View>
                        <Text style={styles.planCardDescription}>{plan.description}</Text>
                        <View style={styles.planBadges}>
                          {recommended?.id === plan.id ? <Text style={styles.recommendBadge}>NEXT RECOMMENDED</Text> : null}
                          {completedCount ? <Text style={styles.completeBadge}>Completed {completedCount}×</Text> : null}
                        </View>
                      </TouchableOpacity>
                      <TouchableOpacity
                        accessibilityRole="button"
                        accessibilityLabel={`Setup for ${plan.title}`}
                        onPress={() => setSelectedPlan({ plan, entry: 'setup' })}
                        style={styles.planSetup}
                      >
                        <Ionicons name="options-outline" size={16} color={TEAL} />
                        <Text style={styles.planSetupLabel}>Setup</Text>
                      </TouchableOpacity>
                    </View>
                  );
                });
              })()}
            </>
          ) : (
          <>
            <ImageBackground
              source={require('./assets/strength/soulanova-strength-hero.jpg')}
              resizeMode="contain"
              style={styles.hero}
              imageStyle={styles.heroImage}
            >
              <View style={styles.heroShade}>
                <Text style={styles.eyebrowLight}>SOULANOVA · STRENGTH</Text>
                <Text style={styles.heroTitle}>Build Strength. Feel Stronger.</Text>
                <Text style={styles.heroSubtitle}>Move with confidence, one session at a time.</Text>
              </View>
            </ImageBackground>

            <View style={styles.guidedSection}>
              <View style={styles.guidedHeading}>
                <View style={styles.guidedBadge}><Ionicons name="barbell-outline" size={17} color={TEAL} /></View>
                <View style={styles.guidedHeadingCopy}>
                  <Text style={styles.guidedSectionEyebrow}>36 ROUTINES · 3 LEVELS</Text>
                  <Text style={styles.guidedSectionTitle}>Guided Workouts</Text>
                </View>
                <Ionicons name="sparkles-outline" size={19} color={TEAL} />
              </View>
              {(['Beginner', 'Intermediate', 'Advanced'] as const).map(level => {
                const details = LEVEL_DETAILS[level];
                return (
                  <TouchableOpacity
                    key={level}
                    accessibilityRole="button"
                    accessibilityLabel={`${level}, 12 guided workouts. ${details.note}`}
                    onPress={() => setSelectedLevel(level)}
                    activeOpacity={0.82}
                    style={styles.workoutOption}
                  >
                    <Image source={SOULSTRENGTH_LEVEL_THUMBNAILS[details.thumbnail]} resizeMode="contain" style={styles.levelThumbnail} accessibilityIgnoresInvertColors />
                    <View style={styles.workoutOptionCopy}>
                      <Text style={styles.levelEyebrow}>{details.label} · {getStrengthWorkouts(level).length} WORKOUTS</Text>
                      <Text style={styles.workoutOptionTitle}>{level}</Text>
                      <Text style={styles.workoutOptionSubtitle}>{details.note}</Text>
                    </View>
                    <View style={styles.levelArrow}><Ionicons name="arrow-forward" size={16} color={TEAL} /></View>
                  </TouchableOpacity>
                );
              })}
            </View>

            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Exercise Reference. Browse 17 exercises." onPress={() => setLibraryOpen(true)} activeOpacity={0.75} style={styles.libraryReference}>
              <View style={styles.referenceIcon}><Ionicons name="book-outline" size={17} color={TEAL} /></View>
              <View style={styles.libraryCopy}>
                <Text style={styles.libraryTitle}>Exercise Reference</Text>
                <Text style={styles.librarySubtitle}>Browse 17 exercises</Text>
              </View>
              <Ionicons name="chevron-forward" size={17} color="#82948C" />
            </TouchableOpacity>
          </>
          )
        ) : (
          <>
            <View style={styles.sectionIntro}>
              <Text style={styles.eyebrow}>SOULSTRENGTH · 17 EXERCISES</Text>
              <Text style={styles.title}>Exercise Library</Text>
              <Text style={styles.subtitle}>Choose a movement to watch its instructor demonstration.</Text>
            </View>
            {GROUP_ORDER.map(group => {
              const exercises = SOULSTRENGTH_EXERCISES.filter(exercise => exercise.muscleGroup === group);
              if (!exercises.length) return null;
              return (
                <View key={group} style={styles.group}>
                  <Text style={styles.groupTitle}>{group}</Text>
                  {exercises.map(exercise => (
                    <TouchableOpacity
                      key={exercise.id}
                      accessibilityRole="button"
                      accessibilityLabel={`Play ${exercise.name}, ${exercise.durationSeconds} seconds`}
                      activeOpacity={0.82}
                      onPress={() => setSelected(exercise)}
                      style={styles.exerciseCard}
                    >
                      <View style={styles.playCircle}><Ionicons name="play" size={16} color={TEAL} /></View>
                      <View style={styles.exerciseCopy}>
                        <Text style={styles.exerciseName}>{exercise.name}</Text>
                        <Text style={styles.exerciseMeta}>{formatDuration(exercise.durationSeconds)} video</Text>
                      </View>
                      <Ionicons name="chevron-forward" size={19} color="#82948C" />
                    </TouchableOpacity>
                  ))}
                </View>
              );
            })}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function StrengthExerciseDetail({ exercise, onBack }: { exercise: StrengthExercise; onBack: () => void }) {
  const player = useVideoPlayer(exercise.video, instance => {
    instance.allowsExternalPlayback = true;
    instance.timeUpdateEventInterval = 1;
    instance.keepScreenOnWhilePlaying = true;
  });
  const videoView = useRef<VideoView>(null);
  const [elapsed,setElapsed]=useState(0);
  const [playbackRequested,setPlaybackRequested] = useState(false);
  const playbackIntent = useRef(false);
  const retryInProgress = useRef(false);
  const [retryRequest,setRetryRequest] = useState(0);
  const [muted,setMuted] = useState(false);
  const [volume,setVolume] = useState(1);
  useEffect(()=>{
    const time=player.addListener('timeUpdate',event=>setElapsed(event.currentTime));
    const end=player.addListener('playToEnd',()=>{
      playbackIntent.current=false;
      setPlaybackRequested(false);
    });
    return()=>{playbackIntent.current=false;time.remove();end.remove();};
  },[player]);
  // eslint-disable-next-line react-hooks/immutability -- Expo players expose mutable native playback properties.
  useEffect(()=>{player.muted=muted;player.volume=volume;},[player,muted,volume]);
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState(false);
  const stalled = useVideoPlaybackStall(player, playbackRequested && !error, retryRequest);

  usePauseWorkoutOnAppExit(() => {
    playbackIntent.current=false;
    setPlaybackRequested(false);
    player.pause();
  });

  useEffect(() => {
    const listener = player.addListener('statusChange', event => {
      setStatus(event.status);
      setError(Boolean(event.error));
    });
    return () => {
      listener.remove();
      player.pause();
    };
  }, [player]);

  const togglePlayback = () => {
    const next = !playbackIntent.current;
    playbackIntent.current=next;
    setPlaybackRequested(next);
    if (!next) player.pause();
    else if (player.duration > 0 && player.currentTime >= player.duration - 0.1) player.replay();
    else player.play();
  };

  const restartVideo = () => {
    if (retryInProgress.current) return;
    retryInProgress.current=true;
    player.pause();
    playbackIntent.current=true;
    setPlaybackRequested(true);
    setElapsed(0);
    setError(false);
    setStatus('loading');
    setRetryRequest(request=>request+1);
    void player.replaceAsync(exercise.video).then(()=>{
      if (playbackIntent.current) player.play();
    }).catch(()=>{
      playbackIntent.current=false;
      setPlaybackRequested(false);
      setStatus('error');
      setError(true);
    }).finally(()=>{retryInProgress.current=false;});
  };

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="dark-content" />
      <View style={{paddingHorizontal:16}}><Header onBack={onBack} backLabel="Exercise Library" /></View>
      <ScrollView contentContainerStyle={styles.detailContainer} showsVerticalScrollIndicator={false}>
        <Text style={styles.eyebrow}>EXERCISE DEMONSTRATION · {exercise.muscleGroup.toUpperCase()}</Text>
        <Text style={styles.title}>{exercise.name}</Text>
        <View style={[styles.videoFrame, { aspectRatio: 16 / 9 }]}>
          <VideoView ref={videoView}
            style={styles.video}
            player={player}
            contentFit="contain"
            nativeControls={false}
            fullscreenOptions={{ enable: true }}
          />
          {status === 'loading' && !error && !stalled ? <View pointerEvents="none" style={styles.videoOverlay}><Text style={styles.overlayText}>Loading demonstration…</Text></View> : null}
          {error || stalled ? <View style={styles.videoOverlay}>
            <Ionicons name="alert-circle-outline" size={25} color="#FFF" />
            <Text style={styles.errorText}>{error ? 'This video could not be played.' : 'Waiting for the exercise video to resume.'}</Text>
            <TouchableOpacity accessibilityRole="button" onPress={restartVideo} style={styles.videoRetry}><Text style={styles.videoRetryText}>Restart video</Text></TouchableOpacity>
          </View> : null}
        </View>
        <PlaybackProgress current={exercise.name} elapsed={elapsed} total={player.duration}/>
        <ProgramPlaybackControls playing={playbackRequested} disabled={error || status==='loading'}
          onToggle={togglePlayback}
          onSeek={seconds=>player.seekBy(seconds)}
          audio={{label:'video audio',muted,volume,toggle:()=>setMuted(value=>!value),setVolume}}
          onFullScreen={()=>{void videoView.current?.enterFullscreen().catch(()=>undefined);}}/>
        <VideoOutputControls player={player} />
        <View style={styles.detailMetaCard}>
          <View style={styles.metaIcon}><Ionicons name="checkmark-circle" size={20} color={TEAL} /></View>
          <View style={{ flex: 1 }}>
            <Text style={styles.metaTitle}>Instructor demonstration</Text>
            <Text style={styles.metaSubtitle}>{formatDuration(exercise.durationSeconds)} · Original video proportions</Text>
          </View>
        </View>
        <Text style={styles.aspectNote}>The original video aspect ratio is retained. Playback uses fit-to-frame display so the instructor and equipment remain visible.</Text>
        <View style={styles.phaseNote}>
          <Text style={styles.phaseTitle}>Demonstration only</Text>
          <Text style={styles.phaseBody}>Guided Workouts combine instructor demonstrations with sets, repetitions, adjustable rest, and session progress.</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function Header({ onBack, backLabel }: { onBack: () => void; backLabel: string }) {
  return <ProgramHeader onBack={onBack} backLabel={backLabel}/>;
}

function formatDuration(seconds: number) {
  const wholeSeconds = Math.round(seconds);
  return `${Math.floor(wholeSeconds / 60)}:${String(wholeSeconds % 60).padStart(2, '0')}`;
}

const styles = StyleSheet.create(premiumStyles({
  safe: { flex: 1, backgroundColor: BG },
  container: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 40 },
  detailContainer: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 36 },
  header: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 15 },
  backButton: { minHeight: 42, flexDirection: 'row', alignItems: 'center', gap: 7, paddingRight: 10 },
  backText: { color: TEAL, fontSize: 13, fontWeight: '700' },
  brand: { color: TEAL, fontSize: 12, fontWeight: '900', letterSpacing: 1.3 },
  hero: { height: 202, borderRadius: 24, overflow: 'hidden', backgroundColor: '#214843', marginBottom: 15 },
  heroImage: { borderRadius: 22 },
  heroShade: { flex: 1, justifyContent: 'flex-end', padding: 20, backgroundColor: 'rgba(8, 36, 35, 0.52)' },
  eyebrowLight: { color: '#D1EEE5', fontSize: 9, fontWeight: '900', letterSpacing: 1.6 },
  heroTitle: { maxWidth: 300, color: '#FFF', fontSize: 26, lineHeight: 30, fontWeight: '800', marginTop: 7 },
  heroSubtitle: { maxWidth: 285, color: '#F0F5F2', fontSize: 11, lineHeight: 16, marginTop: 5 },
  sectionIntro: { marginBottom: 13 },
  guidedSection: { padding: 15, borderRadius: 20, backgroundColor: '#EAF3EF', borderWidth: 1, borderColor: '#DFEBE5' },
  guidedHeading: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 },
  guidedBadge: { width: 40, height: 40, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#D7E9E1' },
  guidedHeadingCopy: { flex: 1 },
  guidedSectionEyebrow: { color: TEAL, fontSize: 8, fontWeight: '900', letterSpacing: 1.1, marginBottom: 3 },
  guidedSectionTitle: { color: INK, fontSize: 18, fontWeight: '800' },
  guidedSectionSubtitle: { color: MUTED, fontSize: 10, lineHeight: 14, marginTop: 2 },
  workoutOption: { flexDirection: 'row', alignItems: 'center', minHeight: 88, paddingHorizontal: 12, borderRadius: 16, backgroundColor: '#FFF', marginTop: 8, borderWidth: 1, borderColor: '#E7EEEA' },
  levelThumbnail: { width: 76, height: 76, borderRadius: 12, overflow: 'hidden', backgroundColor: '#E7F1EC', marginRight: 11 },
  levelEyebrow: { color: TEAL, fontSize: 8, fontWeight: '900', letterSpacing: 0.8 },
  levelArrow: { width: 30, height: 30, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F2F6F3' },
  workoutOptionCopy: { flex: 1 },
  workoutOptionTitle: { color: INK, fontSize: 14, fontWeight: '800', marginTop: 2 },
  workoutOptionSubtitle: { color: MUTED, fontSize: 10, marginTop: 2 },
  planCard: { padding: 13, marginTop: 9, borderRadius: 15, backgroundColor: '#FFF', borderWidth: 1, borderColor: '#E8EEEA' },
  planSetup: { alignSelf: 'flex-end', minHeight: 44, paddingHorizontal: 8, flexDirection: 'row', alignItems: 'center', gap: 5 },
  planSetupLabel: { color: TEAL, fontWeight: '700', fontSize: 13 },
  planCardTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  thumbnailFrame: { width: 98, height: 62, borderRadius: 10, overflow: 'hidden', backgroundColor: '#E7F1EC' },
  workoutThumbnail: { width: '100%', height: '100%' },
  thumbnailChevron: { position: 'absolute', right: 4, bottom: 4, width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.9)' },
  planNumber: { width: 31, height: 31, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: '#E6F2EE' },
  planNumberText: { color: TEAL, fontSize: 10, fontWeight: '900' },
  planCardDescription: { color: MUTED, fontSize: 10, lineHeight: 15, marginTop: 9, paddingLeft: 41 },
  planBadges: { flexDirection: 'row', gap: 7, marginTop: 8, paddingLeft: 41 },
  recommendBadge: { color: TEAL, fontSize: 8, fontWeight: '900', letterSpacing: 0.7, paddingHorizontal: 7, paddingVertical: 4, borderRadius: 8, backgroundColor: '#E7F1EC' },
  completeBadge: { color: '#52675F', fontSize: 8, fontWeight: '800', paddingHorizontal: 7, paddingVertical: 4, borderRadius: 8, backgroundColor: '#F0F3F1' },
  libraryReference: { flexDirection: 'row', alignItems: 'center', minHeight: 55, marginTop: 7, paddingHorizontal: 4, borderTopWidth: 1, borderTopColor: '#E5ECE8' },
  referenceIcon: { width: 30, height: 30, borderRadius: 10, alignItems: 'center', justifyContent: 'center', marginRight: 10, backgroundColor: '#EAF3EF' },
  libraryCopy: { flex: 1 },
  libraryTitle: { color: INK, fontSize: 13, fontWeight: '800' },
  librarySubtitle: { color: MUTED, fontSize: 10, marginTop: 3 },
  eyebrow: { color: TEAL, fontSize: 9, fontWeight: '900', letterSpacing: 1.25, marginBottom: 8 },
  title: { color: INK, fontSize: 24, lineHeight: 30, fontWeight: '800' },
  subtitle: { color: MUTED, fontSize: 12, lineHeight: 18, marginTop: 5 },
  group: { marginTop: 17 },
  groupTitle: { color: INK, fontSize: 15, fontWeight: '800', marginBottom: 8, marginLeft: 2 },
  exerciseCard: { flexDirection: 'row', alignItems: 'center', minHeight: 69, paddingVertical: 11, paddingHorizontal: 12, marginBottom: 8, borderRadius: 15, backgroundColor: '#FFF', borderWidth: 1, borderColor: '#E8EEEA' },
  playCircle: { width: 34, height: 34, borderRadius: 17, backgroundColor: '#E6F2EE', alignItems: 'center', justifyContent: 'center', marginRight: 11 },
  exerciseCopy: { flex: 1, paddingRight: 8 },
  exerciseName: { color: INK, fontSize: 13, lineHeight: 18, fontWeight: '700' },
  exerciseMeta: { color: MUTED, fontSize: 10, lineHeight: 15, marginTop: 3 },
  videoFrame: { width: '100%', marginTop: 15, borderRadius: 17, overflow: 'hidden', backgroundColor: '#142B2B', alignSelf: 'center' },
  video: { width: '100%', height: '100%' },
  videoOverlay: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', gap: 7, backgroundColor: 'rgba(15, 32, 32, 0.72)' },
  overlayText: { color: '#FFF', fontSize: 12, fontWeight: '700' },
  errorText: { color: '#FFF', fontSize: 12, fontWeight: '700', textAlign: 'center', paddingHorizontal: 20 },
  videoRetry: { borderRadius: 18, paddingHorizontal: 16, paddingVertical: 9, backgroundColor: '#F5F3EA' },
  videoRetryText: { color: INK, fontSize: 12, fontWeight: '800' },
  detailMetaCard: { flexDirection: 'row', alignItems: 'center', gap: 11, marginTop: 15, padding: 13, borderRadius: 15, backgroundColor: '#FFF', borderWidth: 1, borderColor: '#E8EEEA' },
  metaIcon: { width: 33, height: 33, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: '#E6F2EE' },
  metaTitle: { color: INK, fontSize: 12, fontWeight: '800' },
  metaSubtitle: { color: MUTED, fontSize: 10, marginTop: 4 },
  aspectNote: { color: MUTED, fontSize: 10, lineHeight: 15, marginTop: 11, paddingHorizontal: 2 },
  phaseNote: { marginTop: 22, padding: 15, borderRadius: 16, backgroundColor: '#E7F1EC' },
  phaseTitle: { color: INK, fontSize: 13, fontWeight: '800' },
  phaseBody: { color: MUTED, fontSize: 11, lineHeight: 16, marginTop: 5 },
},{"title":"title","subtitle":"body","backButton":"back","backText":"backLabel","groupTitle":"section","guidedSectionTitle":"section","planCard":"surface","exerciseCard":"surface","detailMetaCard":"softSurface","workoutOptionTitle":"section"}));
