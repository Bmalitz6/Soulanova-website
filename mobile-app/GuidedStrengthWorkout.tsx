import {ProgramHeader} from './PlatformBuildInfo';
import { premiumStyles } from './design/styles';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppState,
  ActivityIndicator,
  Alert,
  Image,
  Platform,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { VideoView, useVideoPlayer, type VideoPlayer } from 'expo-video';
import { Asset } from 'expo-asset';
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { usePauseWorkoutOnAppExit } from './workoutAppLifecycle';
import {PlaybackProgress, ProgramPlaybackControls} from './ProgramPlaybackControls';
import VideoOutputControls from './VideoOutputControls';
import { SOULSTRENGTH_EXERCISES } from './strengthLibrary';
import { getGuidedVideoPlaybackAction, type GuidedVideoStatus } from './guidedVideoPlayback';
import { useVideoPlaybackStall } from './useVideoPlaybackStall';
import { claimSegmentTransition, claimStrengthSetPlaybackEnd, getNextStrengthSetProgress, getNarrationPlaybackDecision, getStrengthRestAction, nextGuidedWorkoutPhase, releaseStrengthSetPlaybackEnd, shouldAutomaticallyResumeNarratedSegment, type GuidedWorkoutPhase } from './strengthSessionFlow';
import { STRENGTH_COOLDOWN_CUES, STRENGTH_COOLDOWN_VIDEO, STRENGTH_WARMUP_CUES, STRENGTH_WARMUP_VIDEO } from './strengthSessionMedia';
import {
  adjustCurrentRestRemaining,
  getWorkoutProgress,
  getWorkoutSetCount,
  getPlanRestDurations,
  getWorkoutEquipment,
  getStrengthRestPreview,
  isValidCustomRestDuration,
  REST_DURATION_PRESETS,
  type StrengthWorkoutPlan,
} from './strengthWorkouts';
import { SOULSTRENGTH_WORKOUT_THUMBNAILS } from './strengthWorkoutThumbnails';
import { recordStrengthWorkoutEvent } from './strengthWorkoutHistory';
import { makeStrengthWorkoutCompletion, syncPendingStrengthWorkoutCompletions, type StrengthSyncClient } from './strengthWorkoutSync';
import { supabase, supabaseProjectUrl } from './supabase';
import { scheduleAchievementNotification } from './notificationReminders';

const TEAL = '#086B63';
const INK = '#173238';
const MUTED = '#71827B';
const BG = '#F7F8F5';
let narratedSegmentInstanceSequence = 0;
const narratedSegmentTitles = new Map<number, string>();

function logWarmupPlaybackDiagnostic(instanceId: number, event: string, details: Record<string, unknown> = {}) {
  if (__DEV__) console.debug('[SoulStrengthWarmupPlayback]', JSON.stringify({ instanceId, segment: narratedSegmentTitles.get(instanceId) ?? 'unknown', event, at: Date.now(), ...details }));
}

export default function GuidedStrengthWorkout({ plan, userId, onBack, startImmediately = false }: { startImmediately?: boolean; plan: StrengthWorkoutPlan; userId: string | null; onBack: () => void }) {
  const level = plan.level;
  const totalSets = useMemo(() => getWorkoutSetCount(plan), [plan]);
  const [started, setStarted] = useState(startImmediately);
  const [phase, setPhase] = useState<GuidedWorkoutPhase>('warmup');
  const [exerciseIndex, setExerciseIndex] = useState(0);
  const [currentSet, setCurrentSet] = useState(1);
  const [completedSets, setCompletedSets] = useState(0);
  const [completedExerciseIds, setCompletedExerciseIds] = useState<string[]>([]);
  const [exerciseComplete, setExerciseComplete] = useState(false);
  const [paused, setPaused] = useState(false);
  const [resting, setResting] = useState(false);
  const [transitioningToNextExercise, setTransitioningToNextExercise] = useState(false);
  const [restSelection, setRestSelection] = useState<number | 'plan' | 'custom'>('plan');
  const [customRestText, setCustomRestText] = useState('30');
  const [restRemaining, setRestRemaining] = useState(0);
  const [finished, setFinished] = useState(false);
  const guidedView=useRef<VideoView>(null);
  const [guidedMuted,setGuidedMuted]=useState(false);
  const [guidedVolume,setGuidedVolume]=useState(1);
  const [guidedPlayer, setGuidedPlayer] = useState<VideoPlayer | null>(null);

  const [guidedRestartRequest, setGuidedRestartRequest] = useState(0);
  const [completionSaveStatus, setCompletionSaveStatus] = useState<'saving' | 'saved' | 'pending' | 'disabled' | 'local-only' | 'error'>('saving');
  const completionRecorded = useRef(false);
  const completionId = useRef<string | null>(null);
  const currentExercise = plan.exercises[exerciseIndex];
  const video = SOULSTRENGTH_EXERCISES.find(item => item.id === currentExercise?.exerciseId);
  const planRestDurations = useMemo(() => getPlanRestDurations(plan.exercises), [plan.exercises]);
  const customRestValid = isValidCustomRestDuration(customRestText);
  const restOverrideSeconds = typeof restSelection === 'number' ? restSelection : restSelection === 'custom' && customRestValid ? Number(customRestText) : null;
  const effectiveRestSeconds = (exercise: typeof plan.exercises[number]) => restOverrideSeconds ?? exercise.restSeconds;
  const equipment = useMemo(() => getWorkoutEquipment(plan.exercises, SOULSTRENGTH_EXERCISES), [plan.exercises]);
  const onGuidedPlayingChange = useCallback((isPlaying: boolean) => {
    if (isPlaying) setTransitioningToNextExercise(false);
  }, []);
  const onGuidedReadinessChange = useCallback((status: GuidedVideoStatus) => {
    if (status === 'error') setTransitioningToNextExercise(false);
  }, []);

  const progress = getWorkoutProgress(completedSets, totalSets);

  const start = () => {
    setStarted(true);
    setPhase('warmup');
    setPaused(false);
  };

  const finish = () => {
    setResting(false);
    setPaused(false);
    setPhase('completion');
    setFinished(true);
    if (completionRecorded.current) return;
    completionRecorded.current = true;
    if (!userId) {
      setCompletionSaveStatus('local-only');
      return;
    }
    const completion = makeStrengthWorkoutCompletion({
      completion_id: completionId.current ?? undefined,
      user_id: userId,
      workout_id: plan.id,
      workout_title: plan.title,
      difficulty: plan.level,
      duration_minutes: plan.estimatedMinutes,
      completed_at: new Date().toISOString(),
    });
    completionId.current = completion.completion_id;
    void scheduleAchievementNotification(userId, `strength:${completion.completion_id}`, `${plan.title} complete`, 'Nice work showing up for yourself today.', 'strength').catch(() => undefined);
    void recordStrengthWorkoutEvent(AsyncStorage, userId, completion)
      .then(async () => {
        const result = await syncPendingStrengthWorkoutCompletions(AsyncStorage, userId, supabase as unknown as StrengthSyncClient | null, supabaseProjectUrl);
        setCompletionSaveStatus(result === 'synced' ? 'saved' : result === 'disabled' ? 'disabled' : 'pending');
      })
      .catch(() => setCompletionSaveStatus('error'));
  };

  const moveNext = useCallback(() => {
    if (exerciseIndex >= plan.exercises.length - 1) {
      setTransitioningToNextExercise(false);
      setResting(false);
      setPaused(false);
      setPhase(nextGuidedWorkoutPhase('strength'));
      return;
    }
    const nextIndex = exerciseIndex + 1;
    setTransitioningToNextExercise(true);
    setExerciseIndex(nextIndex);
    setCurrentSet(1);
    setExerciseComplete(false);
    setGuidedRestartRequest(value => value + 1);
    setResting(false);
    setRestRemaining(0);
  }, [exerciseIndex, plan.exercises]);

  const finishRest = useCallback(() => {
    setResting(false);
    setRestRemaining(0);
    if (exerciseComplete) moveNext();
    else {
      setTransitioningToNextExercise(true);
      setGuidedRestartRequest(value => value + 1);
    }
  }, [exerciseComplete, moveNext]);

  useEffect(() => {
    if (!started || finished || !resting || paused || restRemaining <= 0) return undefined;
    const timer = setTimeout(() => {
      if (restRemaining <= 1) finishRest();
      else setRestRemaining(value => Math.max(0, value - 1));
    }, 1000);
    return () => clearTimeout(timer);
  }, [finished, finishRest, paused, restRemaining, resting, started]);

  const onGuidedSetEnd = useCallback(() => {
    if (!started || finished || !currentExercise || paused || resting || exerciseComplete) return;
    const progression = getNextStrengthSetProgress(currentSet, currentExercise.sets);
    setCompletedSets(value => Math.min(totalSets, value + 1));
    if (progression.exerciseComplete) {
      setExerciseComplete(true);
      setCompletedExerciseIds(ids => ids.includes(currentExercise.exerciseId) ? ids : [...ids, currentExercise.exerciseId]);
    } else {
      setCurrentSet(progression.currentSet);
    }

    const restSeconds = restOverrideSeconds ?? currentExercise.restSeconds;
    if (restSeconds > 0) {
      setRestRemaining(restSeconds);
      setResting(true);
      return;
    }
    if (getStrengthRestAction(progression.exerciseComplete) === 'next-exercise') moveNext();
    else setGuidedRestartRequest(value => value + 1);
  }, [currentExercise, currentSet, exerciseComplete, finished, moveNext, paused, restOverrideSeconds, resting, started, totalSets]);

  const adjustActiveRest = (delta: number) => {
    if (paused) return;
    const next = adjustCurrentRestRemaining(restRemaining, delta);
    setRestRemaining(next);
    if (next <= 0) finishRest();
  };

  const advancePhase = () => {
    if (phase === 'warmup') {
      setTransitioningToNextExercise(true);
      setPhase(nextGuidedWorkoutPhase('warmup'));
      setPaused(false);
      return;
    }
    if (phase === 'cooldown') finish();
  };

  const leave = () => {
    if (!started || finished) {
      onBack();
      return;
    }
    Alert.alert('Leave this workout?', 'Your progress is only on this screen and will not be saved.', [
      { text: 'Stay', style: 'cancel' },
      { text: 'Leave workout', style: 'destructive', onPress: onBack },
    ]);
  };

  if (finished) {
    return (
      <SafeAreaView style={styles.safe}>
        <StatusBar barStyle="dark-content" />
        <View style={{paddingHorizontal:16}}><Header onBack={onBack} backLabel="Workouts" /></View>
      <ScrollView key="setup" contentContainerStyle={styles.page}>
          <View style={styles.summaryIcon}><Ionicons name="checkmark" size={31} color="#FFF" /></View>
          <Text style={styles.eyebrow}>SOULANOVA · SESSION SUMMARY</Text>
          <Text style={styles.title}>{completedExerciseIds.length === plan.exercises.length ? 'Workout complete' : 'Session complete'}</Text>
          <Text style={styles.subtitle}>{plan.title} · {level} · {plan.estimatedMinutes} min</Text>
          <View style={styles.summaryCard}>
            <SummaryRow label="Exercises completed" value={`${completedExerciseIds.length} of ${plan.exercises.length}`} />
            <SummaryRow label="Sets completed" value={`${completedSets} of ${totalSets}`} />
            <Text style={styles.summaryNote}>Exercise details and health data are not saved; this member’s workout completion is stored on this device and synced to their account when available.</Text>
            <Text style={styles.summaryNote}>{completionSaveStatus === 'saving' ? 'Saving member completion…' : completionSaveStatus === 'saved' ? 'Completion synced to your account.' : completionSaveStatus === 'pending' ? 'Completion is saved on this iPhone and will sync when the account is available.' : completionSaveStatus === 'disabled' ? 'Completion is saved on this iPhone. Account sync is not enabled in this build.' : completionSaveStatus === 'local-only' ? 'Sign in to save member completion.' : 'Account sync could not finish. The saved completion will be retried.'}</Text>
          </View>
          <TouchableOpacity accessibilityRole="button" onPress={onBack} style={styles.primaryButton}>
            <Text style={styles.primaryButtonText}>Return to Exercise Library</Text>
            <Ionicons name="arrow-forward" size={18} color="#FFF" />
          </TouchableOpacity>
        </ScrollView>
      </SafeAreaView>
    );
  }

  if (!started) {
    return (
      <SafeAreaView style={styles.safe}>
        <StatusBar barStyle="dark-content" />
        <View style={{paddingHorizontal:16}}><Header onBack={leave} backLabel="Exercise Library" /></View>
      <ScrollView contentContainerStyle={styles.page} showsVerticalScrollIndicator={false}>
          <Text style={styles.eyebrow}>SOULANOVA · GUIDED SOULSTRENGTH</Text>
          <Text style={styles.title}>{plan.title}</Text>
          <Text style={styles.subtitle}>Welcome. This {plan.estimatedMinutes}-minute estimate includes Bernard’s narrated warm-up and cool-down. Follow your strength routine at a comfortable pace.</Text>
          <TouchableOpacity accessibilityRole="button" disabled={restSelection === 'custom' && !customRestValid} onPress={start} style={[styles.primaryButton, restSelection === 'custom' && !customRestValid ? styles.disabledButton : null]}>
            <Text style={styles.primaryButtonText}>Begin Warm-Up</Text>
            <Ionicons name="arrow-forward" size={18} color="#FFF" />
          </TouchableOpacity>
          <View style={styles.guidanceCard}>
            <Ionicons name="leaf-outline" size={20} color={TEAL} />
            <Text style={styles.guidanceText}>{plan.guidance} Stop if you feel pain, dizziness, or loss of control.</Text>
          </View>
          <Text style={styles.sectionTitle}>Equipment You’ll Need</Text>
          <View style={styles.equipmentCard}>
            {equipment.noEquipmentRequired ? <Text style={styles.equipmentLine}>No equipment required</Text> : null}
            {equipment.required.map(item => <Text key={`required-${item}`} style={styles.equipmentLine}>Required · {item}</Text>)}
            {equipment.optional.map(item => <Text key={`optional-${item}`} style={styles.equipmentOptional}>Optional · {item}</Text>)}
            {equipment.unspecifiedExerciseCount > 0 ? <Text style={styles.equipmentNote}>Equipment is not specified for {equipment.unspecifiedExerciseCount} {equipment.unspecifiedExerciseCount === 1 ? 'movement' : 'movements'}.</Text> : null}
          </View>
          <Text style={styles.sectionTitle}>Rest Between Sets</Text>
          <Text style={styles.restDescription}>Choose an override for this workout. Plan default follows each movement’s prescribed rest.</Text>
          <View style={styles.restChoices}>
            <RestChoice label="Plan default" selected={restSelection === 'plan'} onPress={() => setRestSelection('plan')} />
            {REST_DURATION_PRESETS.map(seconds => <RestChoice key={seconds} label={`${seconds}s`} selected={restSelection === seconds} onPress={() => setRestSelection(seconds)} />)}
            <RestChoice label="Custom" selected={restSelection === 'custom'} onPress={() => setRestSelection('custom')} />
          </View>
          {restSelection === 'custom' ? <View style={styles.customRestRow}><TextInput accessibilityLabel="Custom rest duration in seconds" keyboardType="number-pad" value={customRestText} onChangeText={setCustomRestText} maxLength={3} style={styles.customRestInput} /><Text style={styles.restDescription}>seconds · 10–180 in 5-second increments</Text></View> : null}
          <Text style={styles.restDescription}>{restOverrideSeconds === null ? `Plan default · ${planRestDurations.join('s, ')}s as prescribed` : `Selected rest · ${restOverrideSeconds} seconds between sets and exercises`}</Text>
          <Text style={styles.sectionTitle}>Your routine</Text>
          {plan.exercises.map((item, index) => {
            const exercise = SOULSTRENGTH_EXERCISES.find(entry => entry.id === item.exerciseId);
            if (!exercise) return null;
            return (
              <View key={`${item.exerciseId}-${index}`} style={styles.planRow}>
                <View style={styles.number}><Text style={styles.numberText}>{String(index + 1).padStart(2, '0')}</Text></View>
                <View style={styles.planCopy}>
                  <Text style={styles.exerciseName}>{exercise.name}</Text>
              <Text style={styles.planMeta}>{item.sets} sets · {item.reps} reps · {effectiveRestSeconds(item)}s rest</Text>
                </View>
              </View>
            );
          })}
          <Text style={styles.routineNote}>Each step uses an instructor demonstration. You can adjust rest during the workout.</Text>

        </ScrollView>
      </SafeAreaView>
    );
  }

  if (phase === 'warmup' || phase === 'cooldown') {
    const warmup = phase === 'warmup';
    return (
      <SafeAreaView style={styles.safe}>
        <StatusBar barStyle="dark-content" />
        <View style={{paddingHorizontal:16}}><Header onBack={leave} backLabel="Exit workout" /></View>
      <ScrollView key={phase} contentContainerStyle={styles.page} showsVerticalScrollIndicator={false}>
          <Text style={styles.eyebrow}>STAGE {warmup ? '2' : '4'} OF 5 · {level.toUpperCase()}</Text>
          <Text style={styles.title}>{warmup ? 'Warm up with Bernard' : 'Cool down with Bernard'}</Text>
          <Text style={styles.subtitle}>Follow the instructor at a comfortable pace. Pause or resume the video and narration together.</Text>
          <NarratedVideoSegment
            key={phase}
            title={warmup ? 'Strength Warm-Up V4' : 'Strength & Mobility Cooldown V1'}
            video={warmup ? STRENGTH_WARMUP_VIDEO : STRENGTH_COOLDOWN_VIDEO}
            cues={warmup ? STRENGTH_WARMUP_CUES : STRENGTH_COOLDOWN_CUES}
            paused={paused}
            onPausedChange={setPaused}
            onComplete={advancePhase}
            nextLabel={warmup ? 'Continue to Strength Exercises' : 'Continue to Workout Summary'}
          />
        </ScrollView>
      </SafeAreaView>
    );
  }

  if (!currentExercise || !video) return null;
  const percent = Math.round(progress * 100);

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="dark-content" />
      <View style={{paddingHorizontal:16}}><Header onBack={leave} backLabel="Exit workout" /></View>
      <ScrollView contentContainerStyle={styles.page} showsVerticalScrollIndicator={false}>
        <Text style={styles.eyebrow}>STAGE 3 OF 5 · {level.toUpperCase()} · EXERCISE {exerciseIndex + 1} OF {plan.exercises.length} · SET {currentSet} OF {currentExercise.sets}{exerciseComplete ? ' COMPLETE' : ''}</Text>
        <View style={styles.progressTrack} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: percent }}>
          <View style={[styles.progressFill, { width: `${percent}%` }]} />
        </View>
        <Text style={styles.progressLabel}>{completedSets} of {totalSets} sets complete · {percent}%</Text>
        <Text style={styles.title}>{video.name}</Text>
        <Text style={styles.subtitle}>{currentExercise.sets} sets · {currentExercise.reps} reps</Text>
        <View style={[styles.videoFrame, { aspectRatio: 16 / 9 }]}>
          <GuidedVideo muted={guidedMuted} volume={guidedVolume} viewRef={guidedView} key={video.id} exercise={video} paused={paused || resting} restartRequest={guidedRestartRequest} onSetComplete={onGuidedSetEnd} onPlayer={setGuidedPlayer} onPlayingChange={onGuidedPlayingChange} onReadinessChange={onGuidedReadinessChange} onAppPause={() => setPaused(true)} />
          {resting || transitioningToNextExercise ? (() => {
            const preview = resting
              ? getStrengthRestPreview(plan, exerciseIndex, currentSet, exerciseComplete, SOULSTRENGTH_EXERCISES)
              : getStrengthRestPreview(plan, Math.max(0, exerciseIndex - 1), 1, true, SOULSTRENGTH_EXERCISES);
            if (!preview) return null;
            const previewPlanExercise = transitioningToNextExercise ? plan.exercises[exerciseIndex] : plan.exercises[exerciseIndex + 1];
            const previewEquipment = preview.kind === 'exercise' && previewPlanExercise ? getWorkoutEquipment([previewPlanExercise], SOULSTRENGTH_EXERCISES) : null;
            const equipmentLabels = previewEquipment ? previewEquipment.required.map(item => `Required · ${item}`).concat(previewEquipment.optional.map(item => `Optional · ${item}`)) : [];
            return (
              <View style={styles.restOverlay} accessibilityLabel={`${transitioningToNextExercise || exerciseComplete ? 'Up next' : 'Rest between sets'} ${resting ? formatClock(restRemaining) : 'starting'}`}>
                <Text style={styles.restOverlayTitle}>{transitioningToNextExercise ? 'UP NEXT' : exerciseComplete ? paused ? 'UP NEXT · PAUSED' : 'UP NEXT' : paused ? 'REST PAUSED' : 'REST BETWEEN SETS'}</Text>
                <Text style={styles.restOverlayTime} accessibilityLiveRegion="polite">{resting ? formatClock(restRemaining) : 'Starting…'}</Text>
                {resting ? <Text style={styles.restOverlaySetting}>{restOverrideSeconds === null ? `Plan default · ${currentExercise.restSeconds}s` : `Workout setting · ${restOverrideSeconds}s`}</Text> : null}
                <View style={styles.restPreview}>
                  {preview.exerciseId ? <Image accessibilityLabel={`${preview.exerciseName} instructor thumbnail`} source={SOULSTRENGTH_WORKOUT_THUMBNAILS[preview.exerciseId]} style={styles.restThumbnail} resizeMode="contain" /> : null}
                  <View style={styles.restPreviewCopy}>
                    <Text style={styles.restPreviewName}>{preview.exerciseName}</Text>
                    {preview.kind === 'set' ? <Text style={styles.restPreviewMeta}>Next · Set {preview.setNumber} of {preview.totalSets}</Text> : null}
                    {preview.kind === 'exercise' ? <Text style={styles.restPreviewMeta}>{preview.sets} sets · {preview.reps} reps</Text> : null}
                    {preview.kind === 'exercise' ? <Text style={styles.restPreviewMeta}>{equipmentLabels.length ? equipmentLabels.join(' · ') : previewEquipment?.noEquipmentRequired ? 'No equipment required' : 'Equipment not specified'}</Text> : null}
                  </View>
                </View>
              </View>
            );
          })() : null}
        </View>
        {resting ? (
          <View style={styles.restControlBar}>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Reduce current rest by 15 seconds" disabled={paused} onPress={() => adjustActiveRest(-15)} style={styles.adjustButton}><Text style={styles.adjustText}>−15 sec</Text></TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Add 15 seconds to current rest" disabled={paused} onPress={() => adjustActiveRest(15)} style={styles.adjustButton}><Text style={styles.adjustText}>+15 sec</Text></TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" disabled={paused} onPress={finishRest} style={styles.skipRest}><Text style={styles.skipRestText}>Skip Rest</Text></TouchableOpacity>
          </View>
        ) : null}

        <View style={styles.setCard}>
          <View style={styles.setCopy}>
            <Text style={styles.setEyebrow}>{exerciseComplete ? 'EXERCISE COMPLETE · RESTING' : `EXERCISE ${exerciseIndex + 1} · SET ${currentSet} OF ${currentExercise.sets}`}</Text>
            <Text style={styles.setTarget}>{exerciseComplete ? 'The next movement starts automatically.' : `${currentExercise.reps} reps · one video per set`}</Text>
          </View>

        </View>

        <ProgramPlaybackControls playing={!paused} onToggle={()=>setPaused(!paused)}
          audio={{label:'video audio',muted:guidedMuted,volume:guidedVolume,toggle:()=>setGuidedMuted(value=>!value),setVolume:setGuidedVolume}}
          onFullScreen={()=>{void guidedView.current?.enterFullscreen().catch(()=>undefined);}}/>
        {guidedPlayer ? <VideoOutputControls player={guidedPlayer} /> : null}
        <Text style={styles.instruction}>{currentExercise.instruction}</Text>
        <Text style={styles.noHistory}>Progress is temporary and stays on this screen. No workout history or Apple Health data is written.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

function GuidedVideo({ muted, volume, viewRef, exercise, paused, restartRequest, onSetComplete, onPlayer, onPlayingChange, onReadinessChange, onAppPause }: { muted: boolean; volume: number; viewRef: React.RefObject<VideoView | null>; exercise: (typeof SOULSTRENGTH_EXERCISES)[number]; paused: boolean; restartRequest: number; onSetComplete: () => void; onPlayer: (player: VideoPlayer | null) => void; onPlayingChange: (playing: boolean) => void; onReadinessChange: (status: GuidedVideoStatus) => void; onAppPause: () => void }) {
  const player = useVideoPlayer(exercise.video, instance => {
    instance.allowsExternalPlayback = true;
    instance.loop = false;
    instance.keepScreenOnWhilePlaying = true;
  });
  // Expo exposes native playback settings as mutable properties.
  // eslint-disable-next-line react-hooks/immutability
  useEffect(()=>{player.muted=muted;player.volume=volume;},[player,muted,volume]);
  const [status, setStatus] = useState<GuidedVideoStatus>('loading');
  const [error, setError] = useState<string | null>(null);
  const [retryRequest, setRetryRequest] = useState(0);
  const stalled = useVideoPlaybackStall(player, !paused && status !== 'error', restartRequest + retryRequest);
  const retryInProgress = useRef(false);
  const endGuard = useRef({ claimed: false });
  const onSetCompleteRef = useRef(onSetComplete);
  const appliedRestartRequest = useRef(restartRequest);

  useEffect(() => { onSetCompleteRef.current = onSetComplete; }, [onSetComplete]);

  useEffect(() => {
    if (status === 'readyToPlay' || status === 'error') onReadinessChange(status);
    if (stalled) onReadinessChange('error');
  }, [onReadinessChange, stalled, status]);

  usePauseWorkoutOnAppExit(() => {
    player.pause();
    onPlayingChange(false);
    onAppPause();
  });

  useEffect(() => {
    const action = getGuidedVideoPlaybackAction(status, paused);
    if (action === 'pause') player.pause();
    else {
      if (appliedRestartRequest.current !== restartRequest) {
        releaseStrengthSetPlaybackEnd(endGuard.current);
        appliedRestartRequest.current = restartRequest;
        player.replay();
        return;
      }
      player.play();
    }
  }, [paused, player, restartRequest, status]);

  useEffect(() => {
    onPlayer(player);
    const listener = player.addListener('statusChange', event => {
      setStatus(event.status);
      setError(event.error?.message ?? null);
    });
    const playingListener = player.addListener('playingChange', event => onPlayingChange(event.isPlaying));
    const endListener = player.addListener('playToEnd', () => {
      if (!claimStrengthSetPlaybackEnd(endGuard.current)) return;
      player.pause();
      onSetCompleteRef.current();
    });
    return () => {
      listener.remove();
      playingListener.remove();
      endListener.remove();
      player.pause();
      onPlayer(null);
    };
  }, [onPlayer, onPlayingChange, player]);

  const retry = () => {
    if (retryInProgress.current) return;
    retryInProgress.current = true;
    player.pause();
    setError(null);
    setStatus('loading');
    setRetryRequest(request => request + 1);
    void player.replaceAsync(exercise.video).catch(cause => {
      const message = cause instanceof Error ? cause.message : 'Unknown player error';
      setStatus('error');
      setError(message);
    }).finally(() => {
      retryInProgress.current = false;
    });
  };

  return (
    <>
      <VideoView ref={viewRef} style={styles.video} player={player} contentFit="contain" nativeControls={false} fullscreenOptions={{ enable: true }} />
      {error || stalled ? (
        <View style={styles.videoError}>
          <Text style={styles.videoErrorText}>{error ? 'This video could not be played.' : 'Waiting for the exercise video to resume.'}</Text>
          {error ? <Text selectable style={styles.videoErrorDetail}>{error}</Text> : null}
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Retry demonstration playback" onPress={retry} style={styles.videoRetry}>
            <Text style={styles.videoRetryText}>Restart set video</Text>
          </TouchableOpacity>
        </View>
      ) : null}
    </>
  );
}

function NarratedVideoSegment({
  title,
  video,
  cues,
  paused,
  onPausedChange,
  onComplete,
  nextLabel,
}: {
  title: string;
  video: number;
  cues: typeof STRENGTH_WARMUP_CUES;
  paused: boolean;
  onPausedChange: (paused: boolean) => void;
  onComplete: () => void;
  nextLabel: string;
}) {
  const player = useVideoPlayer(video, instance => {
    instance.allowsExternalPlayback = true;
    instance.loop = false;
    // The warm-up and cooldown videos are silent. On Android the video would
    // still compete for audio focus and pause when the narration starts.
    if (Platform.OS === 'android') instance.muted = true;
    instance.timeUpdateEventInterval = 0.1;
    instance.keepScreenOnWhilePlaying = true;
  });
  // Keep cue playback locally controlled; the active AVAudioSession route sends it
  // to the selected AirPlay output without a second remote player clock.
  const voice = useAudioPlayer(null, { updateInterval: 100, allowsExternalPlayback: false });
  const videoView = useRef<VideoView>(null);
  const [volume,setVolume] = useState(1);
  const [muted,setMuted] = useState(false);
  // eslint-disable-next-line react-hooks/immutability -- Expo players expose mutable native playback properties.
  useEffect(()=>{voice.volume=muted?0:volume;},[voice,muted,volume]);
  const voiceStatus = useAudioPlayerStatus(voice);
  const [videoStatus, setVideoStatus] = useState<GuidedVideoStatus>('loading');
  const [audioUris, setAudioUris] = useState<string[] | null>(null);
  const [videoTime, setVideoTime] = useState(0);
  const [duration, setDuration] = useState(320);
  const [error, setError] = useState<string | null>(null);
  const [narrationError, setNarrationError] = useState<string | null>(null);
  const [videoActuallyPlaying, setVideoActuallyPlaying] = useState(player.playing);
  const [resumeRequest, setResumeRequest] = useState(0);
  const activeCueIndex = useRef(-1);
  const completedCueIndexes = useRef(new Set<number>());
  const transitionState = useRef({ transitioned: false });
  const pausedRef = useRef(paused);
  const displayedSecond = useRef(-1);
  const videoTimeRef = useRef(0);
  const audioStatusRef = useRef(voiceStatus);
  const readyCueIndex = useRef(-1);
  const seekInFlight = useRef(false);
  const observedAudioPlaying = useRef(false);
  const lastTimelineSample = useRef(-1);
  const stalledTimelineSamples = useRef(0);
  const videoTimelineStalled = useRef(false);
  const lastAudioState = useRef('');
  const diagnosticInstanceId = useRef(0);
  const pauseIntent = useRef<'unclassified' | 'manual' | 'app-state' | 'transition'>('unclassified');
  const lastObservedVideoPlaying = useRef(player.playing);
  const automaticResumePending = useRef(false);
  const automaticResumeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onCompleteRef = useRef(onComplete);

  useEffect(() => { onCompleteRef.current = onComplete; }, [onComplete]);

  const cancelAutomaticResume = useCallback((reason: string) => {
    const hadPendingResume = automaticResumePending.current || automaticResumeTimer.current !== null;
    automaticResumePending.current = false;
    if (automaticResumeTimer.current !== null) clearTimeout(automaticResumeTimer.current);
    automaticResumeTimer.current = null;
    if (hadPendingResume) logWarmupPlaybackDiagnostic(diagnosticInstanceId.current, 'automatic-resume-cancelled', { reason, videoTime: Number(videoTimeRef.current.toFixed(2)), appState: AppState.currentState ?? 'unknown' });
  }, []);

  const scheduleAutomaticResume = useCallback((trigger: string, wasPlaying: boolean) => {
    const context = {
      wasPlaying,
      explicitlyPaused: pausedRef.current,
      pauseIntent: pauseIntent.current,
      appState: AppState.currentState ?? 'unknown',
      transitioned: transitionState.current.transitioned,
      reachedEnd: player.duration > 0 && player.currentTime >= player.duration - 0.5,
      playerStatus: player.status,
    };
    if (!shouldAutomaticallyResumeNarratedSegment(context)) {
      logWarmupPlaybackDiagnostic(diagnosticInstanceId.current, 'automatic-resume-blocked', { trigger, ...context, videoTime: Number(player.currentTime.toFixed(2)) });
      return;
    }
    automaticResumePending.current = true;
    if (player.status !== 'readyToPlay') {
      logWarmupPlaybackDiagnostic(diagnosticInstanceId.current, 'automatic-resume-waiting-for-ready', { trigger, ...context, videoTime: Number(player.currentTime.toFixed(2)) });
      return;
    }
    if (automaticResumeTimer.current !== null) return;
    automaticResumeTimer.current = setTimeout(() => {
      automaticResumeTimer.current = null;
      const currentContext = {
        ...context,
        explicitlyPaused: pausedRef.current,
        pauseIntent: pauseIntent.current,
        appState: AppState.currentState ?? 'unknown',
        transitioned: transitionState.current.transitioned,
        reachedEnd: player.duration > 0 && player.currentTime >= player.duration - 0.5,
        playerStatus: player.status,
      };
      if (!automaticResumePending.current || !shouldAutomaticallyResumeNarratedSegment(currentContext)) {
        automaticResumePending.current = false;
        logWarmupPlaybackDiagnostic(diagnosticInstanceId.current, 'automatic-resume-skipped', { trigger, ...currentContext, videoTime: Number(player.currentTime.toFixed(2)) });
        return;
      }
      automaticResumePending.current = false;
      logWarmupPlaybackDiagnostic(diagnosticInstanceId.current, 'automatic-resume-request', { trigger, videoTime: Number(player.currentTime.toFixed(2)), playerStatus: player.status, appState: AppState.currentState ?? 'unknown' });
      player.play();
    }, 250);
  }, [player]);

  useEffect(() => {
    if (diagnosticInstanceId.current === 0) diagnosticInstanceId.current = ++narratedSegmentInstanceSequence;
    narratedSegmentTitles.set(diagnosticInstanceId.current, title);
    let previousAppState = AppState.currentState ?? 'unknown';
    logWarmupPlaybackDiagnostic(diagnosticInstanceId.current, 'segment-mounted', {
      title,
      appState: previousAppState,
      videoStatus: player.status,
      videoPlaying: player.playing,
      videoTime: Number(player.currentTime.toFixed(2)),
    });
    const subscription = AppState.addEventListener('change', nextState => {
      const pauseExpected = previousAppState === 'active' && nextState !== 'active';
      logWarmupPlaybackDiagnostic(diagnosticInstanceId.current, 'app-state-change', {
        previous: previousAppState,
        next: nextState,
        pauseExpected,
        videoTime: Number(videoTimeRef.current.toFixed(2)),
        videoPlaying: player.playing,
        audioPlaying: audioStatusRef.current.playing,
      });
      if (pauseExpected) pauseIntent.current = 'app-state';
      previousAppState = nextState;
    });
    return () => {
      cancelAutomaticResume('segment-unmount');
      logWarmupPlaybackDiagnostic(diagnosticInstanceId.current, 'segment-unmounted', {
        title,
        appState: AppState.currentState ?? 'unknown',
        videoStatus: player.status,
        videoPlaying: player.playing,
        videoTime: Number(videoTimeRef.current.toFixed(2)),
        pauseIntent: pauseIntent.current,
      });
      subscription.remove();
      narratedSegmentTitles.delete(diagnosticInstanceId.current);
    };
  }, [cancelAutomaticResume, player, title]);

  usePauseWorkoutOnAppExit(() => {
    pauseIntent.current = 'app-state';
    cancelAutomaticResume('app-state');
    logWarmupPlaybackDiagnostic(diagnosticInstanceId.current, 'pause-request', {
      reason: 'app-state',
      appState: AppState.currentState ?? 'unknown',
      videoStatus: player.status,
      videoPlaying: player.playing,
      videoTime: Number(videoTimeRef.current.toFixed(2)),
      audioPlaying: audioStatusRef.current.playing,
    });
    pausedRef.current = true;
    player.pause();
    voice.pause();
    onPausedChange(true);
  });

  const processNarrationTimeline = useCallback((timelineSeconds: number) => {
    if (!audioUris || transitionState.current.transitioned) return;
    const status = audioStatusRef.current;
    const decision = getNarrationPlaybackDecision({
      videoTimeSeconds: timelineSeconds,
      videoPlaying: player.playing,
      videoTimelineStalled: videoTimelineStalled.current || player.status !== 'readyToPlay',
      paused: pausedRef.current,
      externalPlaybackActive: player.isExternalPlaybackActive,
      audioLoaded: status.isLoaded,
      audioSeeking: seekInFlight.current,
      audioPlaying: status.playing,
      audioBuffering: status.isBuffering,
      audioCurrentTime: status.currentTime,
      audioDuration: status.duration,
      audioDidJustFinish: status.didJustFinish && observedAudioPlaying.current,
      activeCueIndex: activeCueIndex.current,
      completedCueIndexes: completedCueIndexes.current,
      cues,
    });
    if (__DEV__ && decision.action !== 'none' && decision.action !== 'keep') {
      const cue = 'cueIndex' in decision ? cues[decision.cueIndex] : cues[activeCueIndex.current];
      console.debug('[SoulStrengthNarration]', JSON.stringify({
        event: decision.action,
        videoTime: Number(timelineSeconds.toFixed(2)),
        externalPlayback: player.isExternalPlaybackActive,
        videoStatus: player.status,
        videoPlaying: player.playing,
        bufferedPosition: Number(player.bufferedPosition.toFixed(2)),
        cue: cue?.id,
        cueStart: cue?.startSeconds,
        cueEnd: cue ? cue.startSeconds + cue.durationSeconds : undefined,
        audioPlaying: status.playing,
        audioBuffering: status.isBuffering,
        audioTime: Number(status.currentTime.toFixed(2)),
        audioDuration: Number(status.duration.toFixed(2)),
      }));
    }
    switch (decision.action) {
      case 'start': {
        const uri = audioUris[decision.cueIndex];
        if (!uri) {
          setNarrationError('A recorded narration track is unavailable.');
          return;
        }
        activeCueIndex.current = decision.cueIndex;
        readyCueIndex.current = -1;
        observedAudioPlaying.current = false;
        try { voice.replace(uri); }
        catch (cause) {
          activeCueIndex.current = -1;
          setNarrationError(cause instanceof Error ? cause.message : 'Recorded narration could not be played.');
        }
        break;
      }
      case 'complete':
        completedCueIndexes.current.add(decision.cueIndex);
        activeCueIndex.current = -1;
        readyCueIndex.current = -1;
        observedAudioPlaying.current = false;
        break;
      case 'expired':
        completedCueIndexes.current.add(decision.cueIndex);
        activeCueIndex.current = -1;
        if (__DEV__) console.debug('[SoulStrengthNarration]', JSON.stringify({ event: 'cue-expired-on-video-timeline', cue: cues[decision.cueIndex]?.id, videoTime: timelineSeconds }));
        break;
      case 'pause': voice.pause(); break;
      case 'resume': voice.play(); break;
      case 'seek-forward':
        seekInFlight.current = true;
        void voice.seekTo(decision.offsetSeconds).finally(() => { seekInFlight.current = false; });
        if (!status.playing) voice.play();
        break;
      case 'pause-ahead': voice.pause(); break;
      case 'wait':
      case 'keep':
      case 'none': break;
    }
  }, [audioUris, cues, player, voice]);

  const transitionSegment = useCallback(() => {
    if (!claimSegmentTransition(transitionState.current)) return;
    pauseIntent.current = 'transition';
    cancelAutomaticResume('segment-transition');
    logWarmupPlaybackDiagnostic(diagnosticInstanceId.current, 'pause-request', {
      reason: 'segment-transition',
      appState: AppState.currentState ?? 'unknown',
      videoStatus: player.status,
      videoPlaying: player.playing,
      videoTime: Number(videoTimeRef.current.toFixed(2)),
      audioPlaying: audioStatusRef.current.playing,
    });
    player.pause();
    voice.pause();
    activeCueIndex.current = -1;
    onCompleteRef.current();
  }, [cancelAutomaticResume, player, voice]);

  useEffect(() => {
    void setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'doNotMix', allowsRecording: false, shouldPlayInBackground: false })
      .then(() => logWarmupPlaybackDiagnostic(diagnosticInstanceId.current, 'audio-mode-ready', { interruptionMode: 'doNotMix' }))
      .catch(cause => {
        logWarmupPlaybackDiagnostic(diagnosticInstanceId.current, 'audio-mode-error', { message: cause instanceof Error ? cause.message : 'unknown' });
        setNarrationError(cause instanceof Error ? cause.message : 'Narration audio mode is unavailable.');
      });
    return () => {
      logWarmupPlaybackDiagnostic(diagnosticInstanceId.current, 'audio-mode-reset', { interruptionMode: 'mixWithOthers' });
      // Restore Android's default media behavior for the next program in Silent mode.
      void setAudioModeAsync({ playsInSilentMode: Platform.OS === 'android', interruptionMode: 'mixWithOthers', allowsRecording: false, shouldPlayInBackground: false }).catch(cause => {
        logWarmupPlaybackDiagnostic(diagnosticInstanceId.current, 'audio-mode-reset-error', { message: cause instanceof Error ? cause.message : 'unknown' });
      });
    };
  }, []);

  useEffect(() => {
    let active = true;
    void Asset.loadAsync(cues.map(cue => cue.source)).then(assets => {
      if (!active) return;
      const uris = assets.map(asset => asset.localUri ?? asset.uri);
      if (uris.some(uri => !uri)) throw new Error('A recorded narration file could not be loaded.');
      setAudioUris(uris);
    }).catch(cause => {
      if (active) setNarrationError(cause instanceof Error ? cause.message : 'Recorded narration could not be loaded.');
    });
    return () => { active = false; };
  }, [cues]);

  useEffect(() => {
    const statusSubscription = player.addListener('statusChange', event => {
      setVideoStatus(event.status);
      setError(event.error?.message ?? null);
      if (event.status === 'readyToPlay') setDuration(player.duration || 320);
      logWarmupPlaybackDiagnostic(diagnosticInstanceId.current, 'video-player-status', {
        status: event.status,
        error: event.error?.message,
        externalPlayback: player.isExternalPlaybackActive,
        videoPlaying: player.playing,
        paused: pausedRef.current,
        appState: AppState.currentState ?? 'unknown',
        videoTime: Number(videoTimeRef.current.toFixed(2)),
        bufferedPosition: Number(player.bufferedPosition.toFixed(2)),
      });
      if (event.status === 'readyToPlay' && automaticResumePending.current) scheduleAutomaticResume('player-ready', true);
      if (event.status === 'error') cancelAutomaticResume('player-error');
      processNarrationTimeline(videoTimeRef.current);
    });
    const timeSubscription = player.addListener('timeUpdate', event => {
      if (transitionState.current.transitioned) return;
      if (event.currentTime <= lastTimelineSample.current + 0.015) {
        stalledTimelineSamples.current += 1;
        if (stalledTimelineSamples.current >= 3 && !videoTimelineStalled.current && __DEV__) {
          logWarmupPlaybackDiagnostic(diagnosticInstanceId.current, 'video-timeline-stalled', { videoTime: event.currentTime, externalPlayback: player.isExternalPlaybackActive, playerStatus: player.status, videoPlaying: player.playing });
        }
        if (stalledTimelineSamples.current >= 3) videoTimelineStalled.current = true;
      } else {
        if (videoTimelineStalled.current) logWarmupPlaybackDiagnostic(diagnosticInstanceId.current, 'video-timeline-resumed', { videoTime: event.currentTime, externalPlayback: player.isExternalPlaybackActive, playerStatus: player.status, videoPlaying: player.playing });
        stalledTimelineSamples.current = 0;
        videoTimelineStalled.current = false;
      }
      lastTimelineSample.current = event.currentTime;
      const nextSecond = Math.floor(event.currentTime);
      if (nextSecond !== displayedSecond.current) {
        displayedSecond.current = nextSecond;
        setVideoTime(event.currentTime);
      }

      videoTimeRef.current = event.currentTime;
      processNarrationTimeline(event.currentTime);
    });
    const endSubscription = player.addListener('playToEnd', () => {
      transitionSegment();
    });
    const playingSubscription = player.addListener('playingChange', event => {
      setVideoActuallyPlaying(event.isPlaying);
      const wasPlaying = event.oldIsPlaying ?? lastObservedVideoPlaying.current;
      lastObservedVideoPlaying.current = event.isPlaying;
      const expectedEnd = player.duration > 0 && player.currentTime >= player.duration - 0.5;
      const automaticResumeContext = {
        wasPlaying,
        explicitlyPaused: pausedRef.current,
        pauseIntent: pauseIntent.current,
        appState: AppState.currentState ?? 'unknown',
        transitioned: transitionState.current.transitioned,
        reachedEnd: expectedEnd,
        playerStatus: player.status,
      };
      const unexpectedStop = !event.isPlaying && shouldAutomaticallyResumeNarratedSegment(automaticResumeContext);
      logWarmupPlaybackDiagnostic(diagnosticInstanceId.current, event.isPlaying ? 'video-playing' : unexpectedStop ? 'unexpected-video-stop' : 'video-stopped', {
        isPlaying: event.isPlaying,
        oldIsPlaying: event.oldIsPlaying,
        wasPlaying,
        pauseIntent: pauseIntent.current,
        paused: pausedRef.current,
        playerStatus: player.status,
        appState: AppState.currentState ?? 'unknown',
        externalPlayback: player.isExternalPlaybackActive,
        videoTime: Number(player.currentTime.toFixed(2)),
        duration: Number(player.duration.toFixed(2)),
        bufferedPosition: Number(player.bufferedPosition.toFixed(2)),
        audioPlaying: audioStatusRef.current.playing,
        audioBuffering: audioStatusRef.current.isBuffering,
        timelineStalled: videoTimelineStalled.current,
      });
      if (event.isPlaying) {
        cancelAutomaticResume('player-playing');
        processNarrationTimeline(videoTimeRef.current);
      } else {
        if (unexpectedStop) scheduleAutomaticResume('playing-change', wasPlaying);
        if (!pausedRef.current && audioStatusRef.current.playing) voice.pause();
      }
    });
    const routeSubscription = player.addListener('isExternalPlaybackActiveChange', event => {
      logWarmupPlaybackDiagnostic(diagnosticInstanceId.current, 'output-route-changed', { externalPlayback: event.isExternalPlaybackActive, videoTime: Number(videoTimeRef.current.toFixed(2)), videoPlaying: player.playing, audioPlaying: audioStatusRef.current.playing, audioBuffering: audioStatusRef.current.isBuffering });
      processNarrationTimeline(videoTimeRef.current);
    });
    return () => {
      statusSubscription.remove();
      timeSubscription.remove();
      endSubscription.remove();
      routeSubscription.remove();
      playingSubscription.remove();
      cancelAutomaticResume('player-listener-cleanup');
      logWarmupPlaybackDiagnostic(diagnosticInstanceId.current, 'pause-request', { reason: 'player-effect-cleanup', videoTime: Number(videoTimeRef.current.toFixed(2)), videoPlaying: player.playing, audioPlaying: audioStatusRef.current.playing });
      player.pause();
      voice.pause();
    };
  }, [audioUris, cancelAutomaticResume, cues, player, processNarrationTimeline, scheduleAutomaticResume, transitionSegment, voice]);

  useEffect(() => {
    audioStatusRef.current = voiceStatus;
    if (voiceStatus.playing) observedAudioPlaying.current = true;
    const audioState = `${voiceStatus.isLoaded}:${voiceStatus.playing}:${voiceStatus.isBuffering}`;
    if (__DEV__ && audioState !== lastAudioState.current) {
      lastAudioState.current = audioState;
      logWarmupPlaybackDiagnostic(diagnosticInstanceId.current, 'audio-state-changed', { loaded: voiceStatus.isLoaded, playing: voiceStatus.playing, buffering: voiceStatus.isBuffering, currentTime: Number(voiceStatus.currentTime.toFixed(2)), duration: Number(voiceStatus.duration.toFixed(2)), videoTime: Number(videoTimeRef.current.toFixed(2)), externalPlayback: player.isExternalPlaybackActive, cue: cues[activeCueIndex.current]?.id, appState: AppState.currentState ?? 'unknown' });
    }
    processNarrationTimeline(videoTimeRef.current);
  }, [cues, player, processNarrationTimeline, voiceStatus]);

  useEffect(() => {
    pausedRef.current = paused;
    if (paused) {
      cancelAutomaticResume('paused-state');
      logWarmupPlaybackDiagnostic(diagnosticInstanceId.current, 'pause-request', { reason: pauseIntent.current, source: 'paused-state-effect', appState: AppState.currentState ?? 'unknown', videoTime: Number(videoTimeRef.current.toFixed(2)), videoPlaying: player.playing, audioPlaying: audioStatusRef.current.playing });
      player.pause();
      voice.pause();
      return;
    }
    if (videoStatus === 'readyToPlay' && audioUris) {
      if (!player.playing) logWarmupPlaybackDiagnostic(diagnosticInstanceId.current, 'play-request', { reason: resumeRequest > 0 ? 'resume-request' : 'ready-or-state-effect', appState: AppState.currentState ?? 'unknown', videoTime: Number(videoTimeRef.current.toFixed(2)), pauseIntent: pauseIntent.current });
      player.play();
    }
    processNarrationTimeline(videoTimeRef.current);
  }, [audioUris, cancelAutomaticResume, paused, player, processNarrationTimeline, resumeRequest, videoStatus, voice]);

  useEffect(() => {
    if (!voiceStatus.isLoaded || activeCueIndex.current < 0 || readyCueIndex.current === activeCueIndex.current) return;
    const cueIndex = activeCueIndex.current;
    const cue = cues[cueIndex];
    if (!cue) return;
    const offset = Math.max(0, videoTimeRef.current - cue.startSeconds);
    if (offset >= cue.durationSeconds) {
      completedCueIndexes.current.add(cueIndex);
      activeCueIndex.current = -1;
      readyCueIndex.current = -1;
      if (__DEV__) console.debug('[SoulStrengthNarration]', JSON.stringify({ event: 'cue-expired-before-audio-ready', cue: cue.id, videoTime: videoTimeRef.current }));
      return;
    }
    readyCueIndex.current = cueIndex;
    seekInFlight.current = true;
    void voice.seekTo(offset).then(() => {
      seekInFlight.current = false;
      if (activeCueIndex.current === cueIndex && !pausedRef.current && player.playing && player.status === 'readyToPlay') {
        observedAudioPlaying.current = false;
        voice.play();
      }
    }).catch(cause => {
      seekInFlight.current = false;
      setNarrationError(cause instanceof Error ? cause.message : 'Recorded narration could not be synchronized.');
    });
  }, [cues, player, voice, voiceStatus.isLoaded]);

  const togglePlayback = () => {
          const shouldPause = videoActuallyPlaying && !paused;
          if (shouldPause) {
            pauseIntent.current = 'manual';
            cancelAutomaticResume('manual-pause');
            logWarmupPlaybackDiagnostic(diagnosticInstanceId.current, 'pause-request', { reason: 'manual-control', appState: AppState.currentState ?? 'unknown', videoTime: Number(videoTimeRef.current.toFixed(2)), videoPlaying: player.playing, audioPlaying: audioStatusRef.current.playing });
            onPausedChange(true);
          }
          else {
            pauseIntent.current = 'unclassified';
            logWarmupPlaybackDiagnostic(diagnosticInstanceId.current, 'play-request', { reason: 'manual-resume', appState: AppState.currentState ?? 'unknown', videoTime: Number(videoTimeRef.current.toFixed(2)), playerStatus: player.status });
            pausedRef.current = false;
            onPausedChange(false);
            setResumeRequest(value => value + 1);
          }
  };

  return (
    <>
      <View style={[styles.videoFrame, { aspectRatio: 16 / 9 }]}>
        <VideoView ref={videoView} style={styles.video} player={player} contentFit="contain" nativeControls={false} />
        {videoStatus === 'loading' || !audioUris ? (
          <View pointerEvents="none" style={styles.segmentLoading}><ActivityIndicator color="#FFF" /><Text style={styles.segmentLoadingText}>Preparing video and original narration…</Text></View>
        ) : null}
        {error ? <View style={styles.videoError}><Text style={styles.videoErrorText}>This video segment could not be played.</Text><Text selectable style={styles.videoErrorDetail}>{error}</Text></View> : null}
      </View>
      <PlaybackProgress current="Guided session" elapsed={videoTime} total={duration} label="SESSION"/>
      <ProgramPlaybackControls playing={videoActuallyPlaying&&!paused} onToggle={togglePlayback}
        disabled={!audioUris||Boolean(error)}
        audio={{label:'narration',muted,volume,toggle:()=>setMuted(value=>!value),setVolume}}
        onFullScreen={()=>{void videoView.current?.enterFullscreen().catch(()=>undefined);}}/>
      <VideoOutputControls player={player} />
      <Text style={styles.segmentNotice}>{narrationError ? 'Original narration is temporarily unavailable.' : 'Original Bernard narration is synchronized to the instructor video.'}</Text>
      <View style={styles.setCard}>
        <View style={styles.setCopy}><Text style={styles.setEyebrow}>FOLLOW ALONG</Text><Text style={styles.setTarget}>{title}</Text></View>

      </View>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={nextLabel} onPress={transitionSegment} activeOpacity={0.82} style={styles.primaryButton}>
        <Text style={styles.primaryButtonText}>{nextLabel}</Text><Ionicons name="arrow-forward" size={18} color="#FFF" />
      </TouchableOpacity>
    </>
  );
}

function Header({ onBack, backLabel }: { onBack: () => void; backLabel: string }) {
  return <ProgramHeader onBack={onBack} backLabel={backLabel}/>;
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return <View style={styles.summaryRow}><Text style={styles.summaryLabel}>{label}</Text><Text style={styles.summaryValue}>{value}</Text></View>;
}

function RestChoice({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return <TouchableOpacity accessibilityRole="button" accessibilityState={{ selected }} onPress={onPress} style={[styles.restChoice, selected ? styles.restChoiceSelected : null]}><Text style={[styles.restChoiceText, selected ? styles.restChoiceTextSelected : null]}>{label}</Text></TouchableOpacity>;
}

function formatClock(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

const styles = StyleSheet.create(premiumStyles({
  safe: { flex: 1, backgroundColor: BG },
  page: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 38 },
  header: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 15 },
  backButton: { minHeight: 42, flexDirection: 'row', alignItems: 'center', gap: 7, paddingRight: 10 },
  backText: { color: TEAL, fontSize: 13, fontWeight: '700' },
  brand: { color: TEAL, fontSize: 12, fontWeight: '900', letterSpacing: 1.3 },
  eyebrow: { color: TEAL, fontSize: 9, fontWeight: '900', letterSpacing: 1.3, marginBottom: 7 },
  title: { color: INK, fontSize: 24, lineHeight: 30, fontWeight: '800' },
  subtitle: { color: MUTED, fontSize: 12, lineHeight: 18, marginTop: 5 },
  guidanceCard: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, padding: 13, marginTop: 16, borderRadius: 15, backgroundColor: '#E7F1EC' },
  guidanceText: { flex: 1, color: INK, fontSize: 11, lineHeight: 17 },
  equipmentCard: { padding: 13, borderRadius: 14, backgroundColor: '#FFF', borderWidth: 1, borderColor: '#E8EEEA', gap: 5 },
  equipmentLine: { color: INK, fontSize: 11, fontWeight: '800' },
  equipmentOptional: { color: TEAL, fontSize: 11, fontWeight: '700' },
  equipmentNote: { color: MUTED, fontSize: 10, lineHeight: 15, marginTop: 3 },
  restDescription: { color: MUTED, fontSize: 10, lineHeight: 15, marginBottom: 8 },
  restChoices: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginBottom: 9 },
  restChoice: { minHeight: 37, justifyContent: 'center', paddingHorizontal: 11, borderRadius: 11, backgroundColor: '#FFF', borderWidth: 1, borderColor: '#E4EBE6' },
  restChoiceSelected: { backgroundColor: '#E7F1EC', borderColor: TEAL },
  restChoiceText: { color: MUTED, fontSize: 10, fontWeight: '700' },
  restChoiceTextSelected: { color: TEAL, fontWeight: '900' },
  customRestRow: { flexDirection: 'row', alignItems: 'center', gap: 9, marginBottom: 8 },
  customRestInput: { minWidth: 70, height: 42, paddingHorizontal: 12, borderRadius: 10, backgroundColor: '#FFF', borderWidth: 1, borderColor: '#DCE7E1', color: INK, fontWeight: '800', textAlign: 'center' },
  sectionTitle: { color: INK, fontSize: 16, fontWeight: '800', marginTop: 22, marginBottom: 9 },
  planRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, paddingHorizontal: 11, marginBottom: 7, borderRadius: 14, backgroundColor: '#FFF', borderWidth: 1, borderColor: '#E8EEEA' },
  number: { width: 31, height: 31, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: '#E6F2EE' },
  numberText: { color: TEAL, fontSize: 10, fontWeight: '900' },
  planCopy: { flex: 1 },
  exerciseName: { color: INK, fontSize: 12, lineHeight: 17, fontWeight: '800' },
  planMeta: { color: MUTED, fontSize: 10, marginTop: 4 },
  routineNote: { color: MUTED, fontSize: 10, lineHeight: 15, marginTop: 9 },
  primaryButton: { minHeight: 51, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9, marginTop: 19, paddingHorizontal: 15, borderRadius: 15, backgroundColor: TEAL },
  primaryButtonText: { color: '#FFF', fontSize: 13, fontWeight: '800' },
  progressTrack: { height: 6, borderRadius: 3, backgroundColor: '#DCE7E1', overflow: 'hidden', marginTop: 3 },
  progressFill: { height: 6, borderRadius: 3, backgroundColor: TEAL },
  progressLabel: { color: MUTED, fontSize: 10, marginTop: 6, marginBottom: 16 },
  videoFrame: { width: '100%', marginTop: 14, borderRadius: 17, overflow: 'hidden', backgroundColor: '#142B2B', alignSelf: 'center' },
  segmentLoading: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', gap: 9, backgroundColor: 'rgba(15, 32, 32, 0.76)' },
  segmentLoadingText: { color: '#FFF', fontSize: 11, fontWeight: '700' },
  segmentNotice: { color: MUTED, fontSize: 10, lineHeight: 15, marginTop: 9 },
  segmentError: { color: '#9A3F35', fontSize: 11, lineHeight: 16, marginTop: 8 },
  video: { width: '100%', height: '100%' },
  instruction: { color: INK, fontSize: 11, lineHeight: 17, marginTop: 12 },
  setCard: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: 13, borderRadius: 15, backgroundColor: '#FFF', borderWidth: 1, borderColor: '#E8EEEA', marginTop: 14 },
  setCopy: { flex: 1 },
  setEyebrow: { color: TEAL, fontSize: 9, letterSpacing: 1, fontWeight: '900' },
  setTarget: { color: INK, fontSize: 14, fontWeight: '800', marginTop: 4 },
  pauseButton: { minHeight: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 11, borderRadius: 12, backgroundColor: '#E7F1EC' },
  pauseText: { color: TEAL, fontSize: 11, fontWeight: '800' },
  restControlBar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 9, padding: 9, borderRadius: 13, backgroundColor: '#F0F4F1' },
  restPreview: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 12, padding: 10, borderRadius: 13, backgroundColor: '#FFF' },
  restThumbnail: { width: 74, height: 74, borderRadius: 11, backgroundColor: '#F0F4F1' },
  restPreviewCopy: { flex: 1, gap: 4 },
  restPreviewName: { color: INK, fontSize: 13, fontWeight: '800' },
  restPreviewMeta: { color: MUTED, fontSize: 10, lineHeight: 14 },
  adjustButton: { minWidth: 64, minHeight: 36, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 9, borderRadius: 11, backgroundColor: '#FFF' },
  adjustText: { color: TEAL, fontSize: 11, fontWeight: '800' },
  skipRest: { minHeight: 36, justifyContent: 'center', paddingHorizontal: 10, borderRadius: 10, backgroundColor: '#FFF' },
  skipRestText: { color: MUTED, fontSize: 10, fontWeight: '700' },
  nextButton: { minHeight: 47, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9, marginTop: 9, borderRadius: 14, backgroundColor: '#E6F2EE' },
  nextButtonText: { color: TEAL, fontSize: 12, fontWeight: '800' },
  disabledButton: { opacity: 0.5 },
  noHistory: { color: '#819189', fontSize: 9, lineHeight: 14, textAlign: 'center', marginTop: 12 },
  restOverlay: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', padding: 10, backgroundColor: '#103B38' },
  restOverlayTitle: { color: '#D7EEE5', fontSize: 10, lineHeight: 13, letterSpacing: 1.3, fontWeight: '900', textAlign: 'center' },
  restOverlayTime: { color: '#FFF', fontSize: 38, lineHeight: 42, fontVariant: ['tabular-nums'], fontWeight: '900', marginTop: 1 },
  restOverlaySetting: { color: '#D2E6DD', fontSize: 9, lineHeight: 12, textAlign: 'center' },
  videoError: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', padding: 18, backgroundColor: 'rgba(15, 32, 32, 0.88)' },
  videoErrorText: { color: '#FFF', textAlign: 'center', fontSize: 12, lineHeight: 17, fontWeight: '700' },
  videoErrorDetail: { color: '#D8E8E2', textAlign: 'center', fontSize: 10, lineHeight: 15, marginTop: 8 },
  videoRetry: { minHeight: 38, justifyContent: 'center', marginTop: 10, paddingHorizontal: 17, borderRadius: 12, backgroundColor: '#FFF' },
  videoRetryText: { color: TEAL, fontSize: 11, fontWeight: '800' },
  summaryIcon: { width: 58, height: 58, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: TEAL, marginTop: 18, marginBottom: 20 },
  summaryCard: { padding: 15, marginTop: 20, borderRadius: 16, backgroundColor: '#FFF', borderWidth: 1, borderColor: '#E8EEEA' },
  summaryRow: { minHeight: 39, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: '#EEF2EF' },
  summaryLabel: { color: MUTED, fontSize: 12 },
  summaryValue: { color: INK, fontSize: 13, fontWeight: '800' },
  summaryNote: { color: MUTED, fontSize: 10, lineHeight: 15, marginTop: 12 },
},{"title":"title","subtitle":"body","backButton":"back","backText":"backLabel","sectionTitle":"section","guidanceCard":"softSurface","equipmentCard":"surface","primaryButton":"primary","primaryButtonText":"primaryText","summaryCard":"surface"}));
