import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Image, SafeAreaView, ScrollView, StatusBar, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { VideoView, useVideoPlayer } from 'expo-video';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import VideoOutputControls from './VideoOutputControls';
import { usePauseWorkoutOnAppExit } from './workoutAppLifecycle';
import { chairYogaMediaHeaders, chairYogaPreviewAccess } from './chairYogaAccess';
import { narrationSyncSeekTarget } from './chairYogaSyncCore';
/* Expo Video/Audio players are documented imperative native handles. React's immutability rule
   cannot distinguish their play/pause/seek/property APIs from React state mutation. */
/* eslint react-hooks/immutability: off */
import {
  CHAIR_YOGA_PROGRAMS, chairYogaImageUri, chairYogaLoopCount, chairYogaMovement, chairYogaTransitionTarget,
  chairYogaVideoUri, selectChairYogaNarration, type ChairYogaLevel,
  type ChairYogaMovement, type ChairYogaWorkout,
} from './chairYogaPlaybackCore';

const TEAL = '#086B63';
const INK = '#173238';
const MUTED = '#71827B';
const BG = '#F7F8F5';
type Phase = 'levels' | 'workouts' | 'playing' | 'transition' | 'complete';
type Props = { onBack: () => void };
type AudioRequest = { key: string; uri: string | null; status: string; script: string | null };

export default function ChairYogaScreen({ onBack }: Props) {
  const [phase, setPhase] = useState<Phase>('levels');
  const phaseRef = useRef<Phase>('levels');
  const [level, setLevel] = useState<ChairYogaLevel | null>(null);
  const [workout, setWorkout] = useState<ChairYogaWorkout | null>(null);
  const [movementIndex, setMovementIndex] = useState(0);
  const movementIndexRef = useRef(0);
  const [pass, setPass] = useState(1);
  const passRef = useRef(1);
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false);
  const [transitionRemaining, setTransitionRemaining] = useState(5);
  const transitionRemainingRef = useRef(5);
  const transitionDeadlineRef = useRef<number | null>(null);
  const workoutRef = useRef<ChairYogaWorkout | null>(null);
  const [videoReady, setVideoReady] = useState(false);
  const [audioReady, setAudioReady] = useState(false);
  const [videoTime, setVideoTime] = useState(0);
  const [mediaError, setMediaError] = useState('');
  const [audioError, setAudioError] = useState('');
  const [audioRequest, setAudioRequest] = useState<AudioRequest | null>(null);
  const [narrationEnabled, setNarrationEnabled] = useState(true);
  const [volume, setVolume] = useState(0.8);
  const [muted, setMuted] = useState(false);
  const videoView = useRef<VideoView>(null);
  const requestSequence = useRef(0);
  const audioKeyRef = useRef('');
  const lastHandledEndKey = useRef('');
  const transitionTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  const mediaBaseUrl = chairYogaPreviewAccess.mediaBaseUrl;
  const mediaToken = chairYogaPreviewAccess.mediaToken;
  const headers = useMemo(() => mediaToken ? chairYogaMediaHeaders(mediaToken) : {}, [mediaToken]);
  const player = useVideoPlayer(null, instance => {
    instance.loop = false;
    instance.muted = true;
    instance.timeUpdateEventInterval = 0.5;
    instance.keepScreenOnWhilePlaying = true;
    instance.allowsExternalPlayback = true;
  });

  const currentMovement = useMemo<ChairYogaMovement | null>(() => {
    if (!workout) return null;
    return workout.movementIds[movementIndex] ? chairYogaMovement(workout.movementIds[movementIndex]) : null;
  }, [workout, movementIndex]);
  const nextMovementIndex = workout ? chairYogaTransitionTarget(movementIndex, workout.movementIds.length) : null;
  const nextMovement = workout && nextMovementIndex !== null ? chairYogaMovement(workout.movementIds[nextMovementIndex]) : null;
  const levelLoopCount = level ? chairYogaLoopCount(level.id) : 0;
  const totalWorkoutSeconds = workout && level ? workout.movementIds.reduce((total, id) => total + (chairYogaMovement(id)?.durationSeconds ?? 0) * levelLoopCount, 0) + Math.max(0, workout.movementIds.length - 1) * CHAIR_YOGA_PROGRAMS.playback.transitionDurationSeconds : 0;
  const completedWorkoutSeconds = workout && level ? workout.movementIds.slice(0, movementIndex).reduce((total, id) => total + (chairYogaMovement(id)?.durationSeconds ?? 0) * levelLoopCount, 0) + Math.max(0, movementIndex) * CHAIR_YOGA_PROGRAMS.playback.transitionDurationSeconds + ((pass - 1) * (currentMovement?.durationSeconds ?? 0)) + videoTime : 0;
  const allowPendingAudio = chairYogaPreviewAccess.canPlayPendingNarration;

  const setCurrentPhase = useCallback((next: Phase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);
  const setPausedState = useCallback((next: boolean) => {
    if (next && phaseRef.current === 'transition' && transitionDeadlineRef.current !== null) {
      transitionRemainingRef.current = Math.max(0, Math.ceil((transitionDeadlineRef.current - Date.now()) / 1000));
      setTransitionRemaining(transitionRemainingRef.current);
      transitionDeadlineRef.current = null;
    }
    pausedRef.current = next;
    setPaused(next);
    if (next) player.pause();
  }, [player]);

  useEffect(() => { workoutRef.current = workout; }, [workout]);

  const prepareNarration = useCallback((movementId: string, nextPass: number) => {
    const selection = selectChairYogaNarration(movementId, nextPass, mediaBaseUrl, allowPendingAudio);
    const key = `${movementId}:${nextPass}:${++requestSequence.current}`;
    audioKeyRef.current = key;
    setAudioRequest({ key, uri: selection.uri, status: selection.status, script: selection.script });
    setAudioReady(!selection.uri);
    setAudioError('');
  }, [allowPendingAudio, mediaBaseUrl]);

  const loadMovement = useCallback(async (targetWorkout: ChairYogaWorkout, index: number, nextPass: number, replaceVideo: boolean) => {
    if (!mediaBaseUrl || !mediaToken) {
      setMediaError('Chair Yoga media preview is not configured. Start the local Chair Yoga media server and reload this Development app.');
      return;
    }
    const movement = chairYogaMovement(targetWorkout.movementIds[index]);
    if (!movement) {
      setMediaError('This approved movement is missing from the Chair Yoga catalog.');
      return;
    }
    movementIndexRef.current = index;
    passRef.current = nextPass;
    setMovementIndex(index);
    setPass(nextPass);
    setVideoTime(0);
    setMediaError('');
    setCurrentPhase('playing');
    setPausedState(false);
    prepareNarration(movement.id, nextPass);
    if (replaceVideo) {
      const uri = chairYogaVideoUri(movement, mediaBaseUrl);
      if (!uri) {
        setMediaError('The approved movement video path is invalid.');
        return;
      }
      setVideoReady(false);
      player.pause();
      try {
        await player.replaceAsync({ uri, headers });
      } catch {
        setMediaError('This movement video could not be loaded. Check the local media server and try again.');
      }
    } else {
      player.pause();
      player.currentTime = 0;
      setVideoReady(true);
    }
  }, [headers, mediaBaseUrl, mediaToken, player, prepareNarration, setCurrentPhase, setPausedState]);

  const startWorkout = useCallback((selectedLevel: ChairYogaLevel, selectedWorkout: ChairYogaWorkout) => {
    setLevel(selectedLevel);
    setWorkout(selectedWorkout);
    lastHandledEndKey.current = '';
    void loadMovement(selectedWorkout, 0, 1, true);
  }, [loadMovement]);

  const finishSequence = useCallback(() => {
    player.pause();
    setCurrentPhase('complete');
    setPausedState(false);
  }, [player, setCurrentPhase, setPausedState]);

  const advanceMovement = useCallback(() => {
    if (!workout) return;
    const nextIndex = chairYogaTransitionTarget(movementIndexRef.current, workout.movementIds.length);
    if (nextIndex === null) {
      finishSequence();
      return;
    }
    transitionRemainingRef.current = 5;
    setTransitionRemaining(5);
    transitionDeadlineRef.current = null;
    player.pause();
    setCurrentPhase('transition');
    setPausedState(false);
  }, [finishSequence, player, setCurrentPhase, setPausedState, workout]);

  const onVideoEndRef = useRef<() => void>(() => undefined);
  useEffect(() => {
    onVideoEndRef.current = () => {
    const activeWorkout = workout;
    const activeLevel = level;
    if (!activeWorkout || !activeLevel || phaseRef.current !== 'playing' || pausedRef.current || !currentMovement) return;
    const endKey = `${currentMovement.id}:${passRef.current}`;
    if (lastHandledEndKey.current === endKey) return;
    lastHandledEndKey.current = endKey;
    if (passRef.current < chairYogaLoopCount(activeLevel.id)) {
      void loadMovement(activeWorkout, movementIndexRef.current, passRef.current + 1, false);
      return;
    }
    advanceMovement();
    };
  }, [advanceMovement, currentMovement, level, loadMovement, workout]);

  useEffect(() => {
    const time = player.addListener('timeUpdate', event => setVideoTime(event.currentTime));
    const status = player.addListener('statusChange', event => {
      if (event.status === 'readyToPlay') setVideoReady(true);
      if (event.status === 'error') setMediaError('This movement video could not be loaded. Check the local media server and retry.');
    });
    const ended = player.addListener('playToEnd', () => onVideoEndRef.current());
    return () => { time.remove(); status.remove(); ended.remove(); player.pause(); };
  }, [player]);

  useEffect(() => {
    if (phase !== 'playing' || paused || !videoReady || !audioReady) return;
    player.play();
  }, [audioReady, paused, phase, player, videoReady]);

  useEffect(() => {
    if (phase !== 'transition' || paused) return;
    if (transitionDeadlineRef.current === null) {
      transitionDeadlineRef.current = Date.now() + transitionRemainingRef.current * 1000;
    }
    transitionTimer.current = setInterval(() => {
      if (phaseRef.current !== 'transition' || pausedRef.current) {
        if (transitionTimer.current) clearInterval(transitionTimer.current);
        transitionTimer.current = null;
        return;
      }
      const seconds = Math.max(0, Math.ceil(((transitionDeadlineRef.current ?? Date.now()) - Date.now()) / 1000));
      transitionRemainingRef.current = seconds;
      setTransitionRemaining(seconds);
      if (seconds <= 0) {
        if (transitionTimer.current) clearInterval(transitionTimer.current);
        transitionTimer.current = null;
        transitionDeadlineRef.current = null;
        const activeWorkout = workoutRef.current;
        if (activeWorkout) void loadMovement(activeWorkout, movementIndexRef.current + 1, 1, true);
      }
    }, 120);
    return () => {
      if (transitionTimer.current) clearInterval(transitionTimer.current);
      transitionTimer.current = null;
    };
  }, [loadMovement, paused, phase]);

  const pauseForBackground = useCallback(() => {
    if (phaseRef.current === 'playing' || phaseRef.current === 'transition') setPausedState(true);
    else player.pause();
  }, [player, setPausedState]);
  usePauseWorkoutOnAppExit(pauseForBackground);

  const togglePause = () => {
    if (phase !== 'playing' && phase !== 'transition') return;
    setPausedState(!pausedRef.current);
  };
  const nextMovementNow = () => {
    if (!workout) return;
    lastHandledEndKey.current = '';
    const nextIndex = chairYogaTransitionTarget(movementIndexRef.current, workout.movementIds.length);
    if (nextIndex === null) finishSequence();
    else void loadMovement(workout, nextIndex, 1, true);
  };
  const retryVideo = () => {
    if (workout) void loadMovement(workout, movementIndexRef.current, passRef.current, true);
  };
  const goBack = () => {
    player.pause();
    if (phase === 'playing' || phase === 'transition' || phase === 'complete') {
      setCurrentPhase('workouts');
      setPausedState(false);
      setAudioRequest(null);
      setWorkout(null);
      setMediaError('');
    } else if (phase === 'workouts') {
      setWorkout(null);
      setCurrentPhase('levels');
    } else onBack();
  };

  if (!chairYogaPreviewAccess.canOpen || !mediaBaseUrl || !mediaToken) {
    return <SafeAreaView style={styles.safe}><StatusBar barStyle="dark-content"/><View style={styles.container}><Header onBack={onBack}/><Text style={styles.title}>Chair Yoga Preview</Text><Text style={styles.body}>The local Development media preview is not configured. Production and member playback remain disabled.</Text></View></SafeAreaView>;
  }

  return <SafeAreaView style={styles.safe}>
    <StatusBar barStyle="dark-content" />
    <ScrollView contentContainerStyle={styles.container}>
      <Header onBack={goBack} backLabel={phase === 'levels' ? 'Programs' : 'Back'} />
      <Text style={styles.eyebrow}>SOULANOVA · MINDFUL MOVEMENT</Text>
      <Text accessibilityRole="header" style={styles.title}>Chair Yoga with Miriam</Text>
      {phase === 'levels' ? <>
        <Text style={styles.body}>36 guided workouts · Move comfortably with a stable chair for support.</Text>
        {CHAIR_YOGA_PROGRAMS.levels.map(item => <TouchableOpacity key={item.id} accessibilityRole="button" style={styles.levelCard} onPress={() => { setLevel(item); setCurrentPhase('workouts'); }}>
          <Text style={styles.levelName}>{item.name}</Text><Text style={styles.body}>{item.description}</Text>
          <Text style={styles.cardFoot}>{item.workouts.length} workouts · {chairYogaLoopCount(item.id)} movement loops</Text>
        </TouchableOpacity>)}
      </> : null}
      {phase === 'workouts' && level ? <>
        <Text style={styles.subtitle}>{level.name} · 12 guided workouts</Text>
        {level.workouts.map(item => <TouchableOpacity key={item.id} accessibilityRole="button" style={styles.workoutCard} onPress={() => startWorkout(level, item)}>
          <WorkoutCardArtwork workout={item} mediaBaseUrl={mediaBaseUrl} headers={headers}/>
          <View style={styles.workoutCopy}><Text style={styles.workoutTitle}>{item.title}</Text><Text style={styles.workoutMeta}>{item.emphasis}</Text><Text style={styles.cardFoot}>{item.movementIds.length} movements · {chairYogaLoopCount(level.id)} rounds</Text></View>
          <Ionicons name="chevron-forward" size={18} color="#75603B"/>
        </TouchableOpacity>)}
      </> : null}
      {(phase === 'playing' || phase === 'transition' || phase === 'complete') && workout && level && currentMovement ? <>
        <View style={styles.videoFrame}>
          <VideoView ref={videoView} player={player} style={styles.video} contentFit="contain" nativeControls={false} />
          {phase === 'transition' && nextMovement ? <View style={styles.transitionOverlay}>
            <Text style={styles.transitionLabel}>POSITION TRANSITION · UP NEXT</Text>
            {chairYogaImageUri(nextMovement, mediaBaseUrl) ? <Image source={{ uri: chairYogaImageUri(nextMovement, mediaBaseUrl)!, headers }} style={styles.transitionImage} resizeMode="contain" /> : null}
            <Text style={styles.transitionTitle}>{nextMovement.name}</Text>
            <Text style={styles.transitionTimer}>{paused ? 'Paused' : `${transitionRemaining}s`}</Text>
            <Text style={styles.body}>Set your chair and position before the next movement begins.</Text>
          </View> : null}
          {mediaError ? <View style={styles.errorOverlay}><Text style={styles.errorText}>{mediaError}</Text><TouchableOpacity style={styles.secondaryButton} onPress={retryVideo}><Text style={styles.secondaryText}>Retry movement video</Text></TouchableOpacity></View> : null}
        </View>
        <View style={styles.playerHeading}><Text accessibilityRole="header" style={styles.playerTitle}>{workout.title}</Text><Text style={styles.playerEyebrow}>{level.name} · {movementIndex + 1}/{workout.movementIds.length}</Text></View>
        <View style={styles.movementSummary}>
          <View style={styles.movementRow}><View style={styles.movementCopy}><Text style={styles.movementLabel}>NOW</Text><Text accessibilityLiveRegion="polite" style={styles.movementTitle} numberOfLines={2}>{currentMovement.name}</Text></View><Text style={styles.movementTime}>{Math.floor(videoTime / 60)}:{String(Math.floor(videoTime % 60)).padStart(2,'0')} <Text style={styles.mutedTime}>/ {Math.floor(totalWorkoutSeconds / 60)}:{String(Math.floor(totalWorkoutSeconds % 60)).padStart(2,'0')}</Text></Text></View>
          {nextMovement ? <View style={styles.upNext}><Text style={styles.upNextLabel}>UP NEXT</Text><Text style={styles.upNextTitle} numberOfLines={2}>{nextMovement.name}</Text></View> : null}
        </View>
        <View accessibilityRole="progressbar" accessibilityLabel="Chair Yoga workout progress" accessibilityValue={{min:0,max:100,now:Math.round(totalWorkoutSeconds ? Math.min(100, completedWorkoutSeconds / totalWorkoutSeconds * 100) : 0)}} style={styles.progressTrack}><View style={[styles.progressFill,{width:`${totalWorkoutSeconds ? Math.min(100, completedWorkoutSeconds / totalWorkoutSeconds * 100) : 0}%`}]}/></View>
        <Text style={styles.safetyText}>{audioRequest?.script ?? workout.designNote}</Text>
        <Text style={styles.body}>Use a stable chair and move within a comfortable range.</Text>
        {audioRequest?.status === 'pending-review-preview' ? <Text style={styles.previewNotice}>Development owner preview: this Miriam track is still marked pending individual review; member playback remains gated.</Text> : null}
        {audioRequest?.status === 'not-approved' ? <Text style={styles.previewNotice}>This loop has no individually approved narration file yet. The movement video and written cue remain available.</Text> : null}
        {audioError ? <Text accessibilityRole="alert" style={styles.errorText}>{audioError}</Text> : null}
        <View style={styles.controlsRow}>
          <TouchableOpacity accessibilityRole="button" style={styles.primaryButton} onPress={togglePause} disabled={phase === 'complete'}>
            <Ionicons name={paused ? 'play' : 'pause'} size={19} color="#FFFFFF"/><Text style={styles.primaryText}>{paused ? 'Resume' : 'Pause'}</Text>
          </TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" style={styles.secondaryButton} onPress={nextMovementNow}>
            <Text style={styles.secondaryText}>{nextMovement ? 'Next Movement' : 'Finish Sequence'}</Text>
          </TouchableOpacity>
        </View>
        <View style={styles.audioCard}>
          <Text style={styles.audioTitle}>Miriam narration</Text>
          <View style={styles.controlsRow}>
            <TouchableOpacity accessibilityRole="button" accessibilityState={{selected:narrationEnabled}} style={styles.secondaryButton} onPress={() => setNarrationEnabled(value => !value)}>
              <Text style={styles.secondaryText}>{narrationEnabled ? 'Narration On' : 'Narration Off'}</Text>
            </TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={muted ? 'Unmute Miriam narration' : 'Mute Miriam narration'} style={styles.secondaryButton} onPress={() => setMuted(value => !value)}>
              <Text style={styles.secondaryText}>{muted ? 'Unmute' : 'Mute'}</Text>
            </TouchableOpacity>
          </View>
          <View style={styles.volumeRow}>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Decrease narration volume" style={styles.volumeButton} onPress={() => setVolume(value => Math.max(0, Math.round((value - 0.1) * 10) / 10))}><Text style={styles.volumeButtonText}>−</Text></TouchableOpacity>
            <Text accessibilityRole="text" style={styles.volumeValue}>Volume {Math.round(volume * 100)}%</Text>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Increase narration volume" style={styles.volumeButton} onPress={() => setVolume(value => Math.min(1, Math.round((value + 0.1) * 10) / 10))}><Text style={styles.volumeButtonText}>+</Text></TouchableOpacity>
          </View>
          <Text style={styles.cardFoot}>{audioRequest?.status === 'approved' ? 'Owner-approved narration' : audioRequest?.status === 'pending-review-preview' ? 'Local owner-preview narration' : 'Narration unavailable for this loop'}</Text>
        </View>
        {phase === 'complete' ? <View style={styles.completeCard}><Text style={styles.workoutTitle}>Practice complete</Text><Text style={styles.body}>Take your time before standing. Keep your chair close and return to the level’s workout list when ready.</Text><TouchableOpacity style={styles.primaryButton} onPress={goBack}><Text style={styles.primaryText}>Back to workouts</Text></TouchableOpacity></View> : null}
        <VideoOutputControls player={player}/>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Full screen workout video" style={styles.fullScreenButton} onPress={() => { try { void videoView.current?.enterFullscreen(); } catch { setMediaError('Full-screen playback is unavailable on this device.'); } }}><Ionicons name="expand" size={17} color={TEAL}/><Text style={styles.fullScreenText}>Full screen</Text></TouchableOpacity>
        <NarrationTrack
          key={audioRequest?.key ?? 'no-track'}
          request={audioRequest}
          headers={headers}
          enabled={narrationEnabled}
          playing={phase === 'playing' && videoReady && audioReady && !paused && narrationEnabled}
          muted={muted}
          volume={volume}
          videoTime={videoTime}
          onReady={(key, error) => {
            if (key !== audioKeyRef.current) return;
            setAudioReady(true);
            setAudioError(error ?? '');
          }}
        />
      </> : null}
    </ScrollView>
  </SafeAreaView>;
}

function WorkoutCardArtwork({workout,mediaBaseUrl,headers}:{workout:ChairYogaWorkout;mediaBaseUrl:string;headers:Record<string,string>}){
  const [failed,setFailed]=useState(false);
  const firstMovement=chairYogaMovement(workout.movementIds[0]);
  const uri=firstMovement?chairYogaImageUri(firstMovement,mediaBaseUrl):null;
  return <View style={styles.workoutArtwork}>
    {uri&&!failed?<Image source={{uri,headers}} style={styles.workoutImage} resizeMode="contain" onError={()=>setFailed(true)}/>:<View style={styles.workoutImageFallback}><Ionicons name="body-outline" size={24} color="#75603B"/></View>}
    <View style={styles.artworkPlay}><Ionicons name="play" size={12} color="#FFF"/></View>
  </View>;
}

function NarrationTrack({ request, headers, enabled, playing, muted, volume, videoTime, onReady }: {
  request: AudioRequest | null;
  headers: Record<string, string>;
  enabled: boolean;
  playing: boolean;
  muted: boolean;
  volume: number;
  videoTime: number;
  onReady: (key: string, error: string | null) => void;
}) {
  const source = request?.uri ? { uri: request.uri, headers } : null;
  // Keep narration under the synchronized local player while the audio session
  // routes its sound to a selected AirPlay output.
  const player = useAudioPlayer(source, { updateInterval: 350, keepAudioSessionActive: true, allowsExternalPlayback: false });
  const status = useAudioPlayerStatus(player);
  const readySent = useRef(false);
  const syncing = useRef(false);
  const started = useRef(false);

  useEffect(() => {
    if (!request) return;
    if (!request.uri) {
      if (!readySent.current) { readySent.current = true; onReady(request.key, null); }
      return;
    }
    if (status.error) {
      if (!readySent.current) { readySent.current = true; onReady(request.key, 'Miriam narration could not be loaded. Check the local media server.'); }
      return;
    }
    if (status.isLoaded && !readySent.current) {
      readySent.current = true;
      onReady(request.key, null);
    }
  }, [onReady, request, status.error, status.isLoaded]);

  useEffect(() => {
    player.volume = volume;
    player.muted = muted || !enabled;
  }, [enabled, muted, player, volume]);

  useEffect(() => {
    if (!request?.uri || !status.isLoaded) return;
    if (!playing || !enabled) { player.pause(); return; }
    if (!started.current) {
      started.current = true;
      void player.seekTo(Math.min(videoTime, status.duration || videoTime));
    }
    player.play();
    // Video time is intentionally handled by the separate drift-correction effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, player, playing, request, status.duration, status.isLoaded]);

  useEffect(() => {
    if (!request?.uri || !playing || !enabled || !status.isLoaded || !started.current || syncing.current) return;
    const target = narrationSyncSeekTarget(videoTime, status.currentTime, status.duration);
    if (target === null) return;
    syncing.current = true;
    void player.seekTo(target).finally(() => { syncing.current = false; });
  }, [enabled, player, playing, request, status.currentTime, status.duration, status.isLoaded, videoTime]);
  return null;
}

function Header({ onBack, backLabel = 'Programs' }: { onBack: () => void; backLabel?: string }) {
  return <TouchableOpacity accessibilityRole="button" style={styles.back} onPress={onBack}><Ionicons name="arrow-back" size={19} color={TEAL}/><Text style={styles.backText}>Back to {backLabel}</Text></TouchableOpacity>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: BG },
  container: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 28, gap: 8 },
  back: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 18 },
  backText: { color: TEAL, fontSize: 15, fontWeight: '700' },
  eyebrow: { color: TEAL, fontSize: 12, fontWeight: '800', letterSpacing: 1.2 },
  title: { color: INK, fontSize: 23, lineHeight: 28, fontWeight: '700', marginTop: 2 },
  subtitle: { color: MUTED, fontSize: 13, marginTop: 2, marginBottom: 4, lineHeight: 18 },
  body: { color: MUTED, fontSize: 12, lineHeight: 17, marginTop: 2 },
  levelCard: { backgroundColor: '#FFFFFF', borderRadius: 14, borderWidth: 1, borderColor: '#DCE8E2', padding: 13, marginTop: 5 },
  levelName: { color: INK, fontSize: 17, fontWeight: '700' },
  cardFoot: { color: TEAL, fontSize: 10, lineHeight: 14, fontWeight: '700', marginTop: 2 },
  workoutCard: { backgroundColor: '#FFFFFF', borderRadius: 13, borderWidth: 1, borderColor: '#DCE8E2', minHeight: 88, padding: 6, marginTop: 5, flexDirection: 'row', alignItems: 'center', gap: 9 },
  workoutArtwork: { width: 76, height: 76, flexShrink: 0, borderRadius: 10, backgroundColor: '#E7EDDF', overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  workoutImage: { width: '100%', height: '100%' },
  workoutImageFallback: { width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center' },
  artworkPlay: { position: 'absolute', right: 4, bottom: 4, width: 22, height: 22, borderRadius: 11, backgroundColor: 'rgba(18,61,50,0.92)', alignItems: 'center', justifyContent: 'center' },
  workoutCopy: { flex: 1, minWidth: 0, gap: 1, paddingVertical: 3 },
  workoutMeta: { color: MUTED, fontSize: 10, lineHeight: 13 },
  workoutTitle: { color: INK, fontSize: 14, lineHeight: 18, fontWeight: '700', flexShrink: 1 },
  videoFrame: { width: '100%', aspectRatio: 16 / 9, borderRadius: 14, overflow: 'hidden', backgroundColor: '#152526', marginTop: 6 },
  video: { width: '100%', height: '100%' },
  playerHeading: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 },
  playerTitle: { flex: 1, minWidth: 0, color: INK, fontSize: 17, lineHeight: 22, fontWeight: '700' },
  playerEyebrow: { color: TEAL, fontSize: 9, fontWeight: '700', paddingTop: 3 },
  movementSummary: { backgroundColor: '#FFFFFF', borderColor: '#E1D8C3', borderWidth: 1, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 7, gap: 5 },
  movementRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  movementCopy: { flex: 1, minWidth: 0, gap: 1 },
  movementLabel: { color: '#75603B', fontSize: 8, lineHeight: 11, letterSpacing: 0.8, fontWeight: '700' },
  movementTitle: { color: INK, fontSize: 13, lineHeight: 17, fontWeight: '600' },
  movementTime: { color: INK, fontSize: 10, fontVariant: ['tabular-nums'], fontWeight: '600' },
  mutedTime: { color: MUTED, fontWeight: '400' },
  upNext: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#D8C79F', paddingTop: 4, flexDirection: 'row', gap: 8, alignItems: 'center' },
  upNextLabel: { color: '#75603B', fontSize: 8, lineHeight: 11, fontWeight: '700', letterSpacing: 0.6 },
  upNextTitle: { flex: 1, color: MUTED, fontSize: 10, lineHeight: 14 },
  progressTrack: { height: 4, borderRadius: 2, backgroundColor: '#D9D2C3', overflow: 'hidden' },
  progressFill: { height: 4, backgroundColor: TEAL },
  safetyText: { color: INK, backgroundColor: '#EAF4F0', padding: 9, borderRadius: 10, fontSize: 11, lineHeight: 16 },
  fullScreenButton: { minHeight: 40, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 8 },
  fullScreenText: { color: TEAL, fontSize: 11, fontWeight: '700' },
  previewNotice: { color: '#7A4A00', backgroundColor: '#FFF3D7', padding: 11, borderRadius: 10, lineHeight: 18, marginTop: 10, fontSize: 12 },
  controlsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 9, marginTop: 12 },
  primaryButton: { minHeight: 48, flexGrow: 1, backgroundColor: TEAL, paddingHorizontal: 15, borderRadius: 12, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 },
  primaryText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  secondaryButton: { minHeight: 46, flexGrow: 1, borderRadius: 12, backgroundColor: '#E5F1EC', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 13 },
  secondaryText: { color: TEAL, fontWeight: '800', fontSize: 14 },
  audioCard: { backgroundColor: '#FFFFFF', borderRadius: 15, borderWidth: 1, borderColor: '#DCE8E2', padding: 14, marginTop: 14 },
  audioTitle: { color: INK, fontSize: 17, fontWeight: '800' },
  volumeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 18, marginTop: 9 },
  volumeButton: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: '#E5F1EC' },
  volumeButtonText: { color: TEAL, fontSize: 25, fontWeight: '700' },
  volumeValue: { color: INK, minWidth: 100, textAlign: 'center', fontWeight: '700' },
  timeText: { color: MUTED, textAlign: 'right', fontSize: 12, marginTop: 7 },
  transitionOverlay: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(15,38,36,0.94)', padding: 18, alignItems: 'center', justifyContent: 'center' },
  transitionImage: { width: 96, height: 72, marginTop: 8 },
  transitionLabel: { color: '#B7E1D5', fontSize: 11, fontWeight: '900', textAlign: 'center', letterSpacing: 1 },
  transitionTitle: { color: '#FFFFFF', fontSize: 22, lineHeight: 29, textAlign: 'center', fontWeight: '800', marginTop: 10 },
  transitionTimer: { color: '#FFFFFF', fontSize: 31, fontWeight: '800', marginTop: 8 },
  errorOverlay: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(15,38,36,0.9)', alignItems: 'center', justifyContent: 'center', padding: 18 },
  errorText: { color: '#A42D28', fontSize: 14, lineHeight: 20, marginTop: 8 },
  completeCard: { backgroundColor: '#EAF4F0', padding: 16, borderRadius: 14, marginTop: 14 },
});
