import {ProgramHeader} from './PlatformBuildInfo';
/* eslint react-hooks/immutability: "off" -- Expo Audio exposes imperative native player objects that must be controlled from UI/event callbacks. */
import {ApprovedProgramHero} from './design/ApprovedProgramHero';
import { premiumStyles } from './design/styles';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AppState, SafeAreaView, ScrollView, StatusBar, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useAudioPlayer, useAudioPlayerStatus, setAudioModeAsync } from 'expo-audio';
import { PlaybackProgress, ProgramPlaybackControls } from './ProgramPlaybackControls';
import { Ionicons } from '@expo/vector-icons';
import { MEDITATION_SESSIONS, MeditationSession } from './libraryAssets';

const TEAL = '#086B63';
const INK = '#173238';
const MUTED = '#71827B';
const BG = '#F7F8F5';

function formatTime(seconds: number) {
  const value = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
}

function Action({ title, onPress, secondary = false, disabled = false }: { title: string; onPress: () => void; secondary?: boolean; disabled?: boolean }) {
  return <TouchableOpacity disabled={disabled} onPress={onPress} activeOpacity={0.82} style={[styles.action, secondary && styles.secondaryAction, disabled && styles.disabled]}><Text style={[styles.actionText, secondary && styles.secondaryText]}>{title}</Text></TouchableOpacity>;
}

function LevelControl({ label, value, onChange }: { label: string; value: number; onChange: (next: number) => void }) {
  return <View style={styles.volumeRow}><View style={{ flex: 1 }}><Text style={styles.volumeTitle}>{label}</Text><Text style={styles.volumeValue}>{value}%</Text></View><TouchableOpacity accessibilityLabel={`Lower ${label}`} style={styles.stepButton} onPress={() => onChange(Math.max(0, value - 10))}><Text style={styles.stepText}>−</Text></TouchableOpacity><TouchableOpacity accessibilityLabel={`Raise ${label}`} style={styles.stepButton} onPress={() => onChange(Math.min(100, value + 10))}><Text style={styles.stepText}>+</Text></TouchableOpacity></View>;
}

export type ProtectedMeditationAudio={voiceURL:string;oceanURL:string;expiresAt:number};
export type MeditationAudioResolver=(session:MeditationSession,memberId:string)=>Promise<ProtectedMeditationAudio>;
export default function MeditationScreen({ onBack, memberId, resolveAudio }: { onBack: () => void; memberId:string|null; resolveAudio?:MeditationAudioResolver }) {
  const [durationFilter, setDurationFilter] = useState<'All' | 10 | 20>('All');
  const [selected, setSelected] = useState<MeditationSession | null>(null);
  const [voiceOn, setVoiceOn] = useState(true);
  const [oceanOn, setOceanOn] = useState(true);
  const [voiceVolume, setVoiceVolume] = useState(85);
  const [oceanVolume, setOceanVolume] = useState(45);
  const [playing, setPlaying] = useState(false);
  const [notice, setNotice] = useState('Choose a guided practice to begin.');
  const voice = useAudioPlayer(null, { updateInterval: 500 });
  const ocean = useAudioPlayer(null, { updateInterval: 500 });
  const voiceStatus = useAudioPlayerStatus(voice);
  const oceanStatus = useAudioPlayerStatus(ocean);
  const hasPlayedRef = useRef(false);
  const leaseUntil = useRef(0);
  const loadedSession = useRef<string|null>(null);
  const requestEpoch = useRef(0);
  const currentMember = useRef(memberId);
  useEffect(()=>{currentMember.current=memberId;const epoch=requestEpoch;return()=>{epoch.current++;};},[memberId]);
  const userActionRef = useRef(false);
  const playingRef = useRef(false);
  const setPlaybackState = (next: boolean) => {
    playingRef.current = next;
    setPlaying(next);
  };
  const elapsed = selected ? Math.min(selected.minutes * 60, voiceStatus.currentTime) : 0;
  const remaining = selected ? Math.max(0, selected.minutes * 60 - elapsed) : 0;

  const sessions = useMemo(() => durationFilter === 'All' ? MEDITATION_SESSIONS : MEDITATION_SESSIONS.filter(item => item.minutes === durationFilter), [durationFilter]);

  useEffect(() => {
    void setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: 'doNotMix' }).catch(() => setNotice('Background audio is unavailable in this build. Keep the app open to listen.'));
    const voiceSubscription = voice.addListener('playbackStatusUpdate', status => {
      if (status.playing) hasPlayedRef.current = true;
      if (status.error) {
        userActionRef.current = true;
        setPlaybackState(false); ocean.pause();
        setNotice('Unable to load the recorded voice. Check your connection, then start the session again.');
        setTimeout(() => { userActionRef.current = false; }, 150);
      } else if (status.didJustFinish) {
        userActionRef.current = true;
        ocean.pause();
        setPlaybackState(false);
        voice.setActiveForLockScreen(false);
        setNotice('Session complete. Take a moment before returning.');
        setTimeout(() => { userActionRef.current = false; }, 100);
      } else if (!status.playing && playingRef.current && hasPlayedRef.current && !userActionRef.current && status.isLoaded && !status.isBuffering) {
        ocean.pause(); setPlaybackState(false);
        setNotice('Playback paused by an audio interruption. Tap Resume when ready.');
      }
    });
    const oceanSubscription = ocean.addListener('playbackStatusUpdate', status => {
      if (status.error) { ocean.pause(); setOceanOn(false); setNotice('Ocean ambience is unavailable; the recorded voice can continue.'); }
    });
    const appSubscription = AppState.addEventListener('change', state => {
      if (state === 'active' && playingRef.current) setNotice('Your meditation is continuing. Use Pause or Stop whenever you need.');
    });
    return () => {
      voiceSubscription.remove();
      oceanSubscription.remove();
      appSubscription.remove();
      voice.pause(); ocean.pause(); voice.setActiveForLockScreen(false);
    };
  }, [voice, ocean]);

  useEffect(() => {
    if (playing && voiceStatus.isLoaded && oceanStatus.isLoaded && Math.abs(oceanStatus.currentTime - voiceStatus.currentTime) > 1.4) {
      void ocean.seekTo(voiceStatus.currentTime).catch(() => undefined);
    }
  }, [playing, voiceStatus.currentTime, voiceStatus.isLoaded, oceanStatus.currentTime, oceanStatus.isLoaded, ocean]);

  const setVoiceLevel = (value: number) => {
    setVoiceVolume(value); voice.volume = voiceOn ? value / 100 : 0;
  };
  const setOceanLevel = (value: number) => {
    setOceanVolume(value); ocean.volume = oceanOn ? value / 100 : 0;
  };
  const toggleVoice = () => {
    const next = !voiceOn; setVoiceOn(next); voice.volume = next ? voiceVolume / 100 : 0;
  };
  const toggleOcean = () => {
    const next = !oceanOn; setOceanOn(next); ocean.volume = next ? oceanVolume / 100 : 0;
  };

  const pause = () => {
    requestEpoch.current++;
    userActionRef.current = true;
    voice.pause(); ocean.pause(); setPlaybackState(false);
    setNotice('Session paused. Your place is saved on this device.');
    setTimeout(() => { userActionRef.current = false; }, 150);
  };
  const stop = () => {
    pause();
    void voice.seekTo(0).catch(() => undefined); void ocean.seekTo(0).catch(() => undefined);
    voice.setActiveForLockScreen(false);
    setNotice('Session stopped. Your place is reset.');
  };

  const start = async (session: MeditationSession, restart = true) => {
    if(!memberId||!resolveAudio){setNotice(memberId?'Guided audio is unavailable in this build.':'Sign in to enjoy guided meditation.');return;}
    const epoch=++requestEpoch.current,expectedMember=memberId;
    setNotice('Loading approved audio…');
    try {
      const lease=await resolveAudio(session,expectedMember);
      if(epoch!==requestEpoch.current||currentMember.current!==expectedMember)return;
      if(!Number.isFinite(lease.expiresAt)||lease.expiresAt<=Date.now())throw Error('MEDIA_UNAVAILABLE');
      const changingSession = loadedSession.current !== session.id;
      const replaceSource=changingSession||leaseUntil.current<=Date.now()+30000;
      if (replaceSource) {
        userActionRef.current = true;
        voice.pause(); ocean.pause();
        voice.replace(lease.voiceURL);
        ocean.replace(lease.oceanURL);
        leaseUntil.current=lease.expiresAt;
        loadedSession.current=session.id;
        setSelected(session);
        hasPlayedRef.current = false;
      }
      // A newly replaced source already starts at zero; only seek a loaded session on replay.
      if (restart && !replaceSource && voiceStatus.isLoaded && oceanStatus.isLoaded) { await voice.seekTo(0); await ocean.seekTo(0); }
      await setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: 'doNotMix' });
      if(epoch!==requestEpoch.current||currentMember.current!==expectedMember)return;
      voice.volume = voiceOn ? voiceVolume / 100 : 0;
      ocean.volume = oceanOn ? oceanVolume / 100 : 0;
      voice.setActiveForLockScreen(true, { title: session.title, artist: 'Soulanova · Benjamin', albumTitle: 'Guided Meditation' });
      userActionRef.current = true;
      voice.play();
      ocean.play();
      setPlaybackState(true);
      setNotice('Playing approved recorded audio. Voice and ocean are controlled separately.');
      setTimeout(() => { userActionRef.current = false; }, 400);
    } catch {
      if(epoch!==requestEpoch.current||currentMember.current!==expectedMember)return;
      setPlaybackState(false);
      setNotice('Unable to load this meditation audio. Check your connection and try again.');
    }
  };

  return <SafeAreaView style={styles.safe}><StatusBar barStyle="dark-content" /><View style={{paddingHorizontal:16}}><ProgramHeader backLabel={selected?'All sessions':'Programs'} onBack={selected?()=>{pause();setSelected(null);}:onBack}/></View>
      <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
    {selected ? <><Text style={styles.eyebrow}>MINDFULNESS</Text><Text style={styles.title}>{selected.title}</Text><Text style={styles.subtitle}>{`${selected.subtitle} · ${selected.minutes} minutes`}</Text></> : <ApprovedProgramHero image={require('./assets/approved-programs/meditation-hero.png')} imageLabel="A quiet moment outdoors" eyebrow="SOULANOVA · MAKE SPACE FOR CALM" title="Guided Meditation" description="Choose from 17 approved guided sessions. Find a quiet moment for yourself."/>}
    {selected ? <>
      <View style={styles.playerCard}>
        <View style={styles.timerRing}><Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.4} style={styles.timer}>{formatTime(remaining)}</Text><Text style={styles.timerCaption}>REMAINING</Text></View>
        <PlaybackProgress current={selected.subtitle} elapsed={elapsed} total={selected.minutes*60} label="SESSION"/>
        <View style={styles.actions}><ProgramPlaybackControls playing={playing} onToggle={()=>playing?pause():void start(selected,elapsed===0||remaining===0)} disabled={!memberId||!resolveAudio}
          onSeek={voiceStatus.isLoaded&&oceanStatus.isLoaded?seconds=>{
            const position=Math.max(0,Math.min(selected.minutes*60,voiceStatus.currentTime+seconds));
            void Promise.all([voice.seekTo(position),ocean.seekTo(position)]).catch(()=>setNotice('Unable to seek in this session.'));
          }:undefined}/><Action title="Stop" secondary onPress={stop} disabled={!playing && elapsed === 0} /></View>
        <Text accessibilityRole="text" style={styles.notice}>{notice || (resolveAudio && voiceStatus.isBuffering ? 'Buffering audio…' : '')}</Text>
      </View>
      <View style={styles.card}><Text style={styles.cardTitle}>Audio mix</Text><Text style={styles.help}>Recorded Benjamin narration and ocean ambience can be adjusted independently.</Text>
        <Toggle label="Voice Guide" value={voiceOn} onPress={toggleVoice} />
        <LevelControl label="Voice volume" value={voiceVolume} onChange={setVoiceLevel} />
        <Toggle label="Ocean ambience" value={oceanOn} onPress={toggleOcean} />
        <LevelControl label="Ocean volume" value={oceanVolume} onChange={setOceanLevel} />
      </View>
      <Text style={styles.disclaimer}>For general well-being. You can pause or stop at any time.</Text>
    </> : <>
      <View style={styles.filters}><Text style={styles.filterLabel}>DURATION</Text>{(['All', 10, 20] as const).map(value => <TouchableOpacity key={value} onPress={() => setDurationFilter(value)} style={[styles.filter, durationFilter === value && styles.filterSelected]}><Text style={[styles.filterText, durationFilter === value && styles.filterTextSelected]}>{value === 'All' ? 'All' : `${value} min`}</Text></TouchableOpacity>)}</View>
      {sessions.map(item => <TouchableOpacity key={item.id} style={styles.sessionCard} onPress={() => { setSelected(item); void start(item); }} activeOpacity={0.82}><View style={styles.sessionIcon}><Ionicons name="leaf-outline" size={20} color={TEAL} /></View><View style={{ flex: 1 }}><Text style={styles.sessionTitle}>{item.title}</Text><Text style={styles.sessionSubtitle}>{item.subtitle}</Text></View><View style={styles.sessionTime}><Text style={styles.sessionMinutes}>{item.minutes}</Text><Text style={styles.minLabel}>MIN</Text></View><Ionicons name={resolveAudio?"play-circle":"lock-closed-outline"} size={27} color={TEAL} /></TouchableOpacity>)}
      {!resolveAudio&&<View style={styles.loadingNote}><Text style={styles.loadingText}>Guided audio is temporarily unavailable.</Text></View>}
    </>}
  </ScrollView></SafeAreaView>;
}

function Toggle({ label, value, onPress }: { label: string; value: boolean; onPress: () => void }) {
  return <TouchableOpacity accessibilityRole="switch" accessibilityState={{ checked: value }} onPress={onPress} style={styles.toggleRow}><Text style={styles.toggleLabel}>{label}</Text><View style={[styles.toggle, value && styles.toggleOn]}><View style={[styles.toggleKnob, value && styles.toggleKnobOn]} /></View><Text style={[styles.toggleState, value && styles.toggleStateOn]}>{value ? 'On' : 'Off'}</Text></TouchableOpacity>;
}

const styles = StyleSheet.create(premiumStyles({
  safe: { flex: 1, backgroundColor: BG }, container: { padding: 20, paddingBottom: 42 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 28 },
  back: { flexDirection: 'row', alignItems: 'center', gap: 5, minWidth: 110 }, backText: { color: TEAL, fontSize: 14, fontWeight: '700' }, brand: { color: TEAL, fontSize: 13, fontWeight: '900', letterSpacing: 2 },
  eyebrow: { color: TEAL, fontSize: 11, fontWeight: '800', letterSpacing: 2, marginBottom: 8 }, title: { color: INK, fontSize: 29, fontWeight: '800' }, subtitle: { color: MUTED, fontSize: 15, marginTop: 7, marginBottom: 22 },
  filters: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 15 }, filterLabel: { color: MUTED, fontSize: 10, fontWeight: '800', letterSpacing: 1.2, marginRight: 4 }, filter: { borderWidth: 1, borderColor: '#D3E1DB', borderRadius: 16, paddingVertical: 8, paddingHorizontal: 13, backgroundColor: '#FFF' }, filterSelected: { backgroundColor: TEAL, borderColor: TEAL }, filterText: { color: INK, fontSize: 12, fontWeight: '700' }, filterTextSelected: { color: '#FFF' },
  sessionCard: { minHeight: 78, backgroundColor: '#FFF', borderRadius: 17, padding: 13, marginBottom: 10, flexDirection: 'row', alignItems: 'center', gap: 11, borderWidth: 1, borderColor: '#E7ECE8' }, sessionIcon: { width: 40, height: 40, borderRadius: 14, backgroundColor: '#EAF3EF', alignItems: 'center', justifyContent: 'center' }, sessionTitle: { color: INK, fontSize: 15, fontWeight: '800' }, sessionSubtitle: { color: MUTED, fontSize: 12, marginTop: 4 }, sessionTime: { alignItems: 'center', minWidth: 28 }, sessionMinutes: { color: TEAL, fontWeight: '900', fontSize: 15 }, minLabel: { color: MUTED, fontSize: 8, letterSpacing: 1 },
  playerCard: { backgroundColor: '#E8F1EC', borderRadius: 24, padding: 12, marginBottom: 16 }, timerRing: { alignSelf:'center', width: 180, height: 180, borderRadius: 90, borderWidth: 7, borderColor: TEAL, backgroundColor: '#F8FAF7', alignItems: 'center', justifyContent: 'center', marginVertical: 8 }, timer: { width:'86%',textAlign:'center', color: INK, fontSize: 45, fontWeight: '800', fontVariant: ['tabular-nums'] }, timerCaption: { color: TEAL, fontSize: 10, fontWeight: '900', letterSpacing: 1.7, marginTop: 3 }, elapsed: { color: MUTED, fontSize: 13, marginTop: 8 }, actions: { gap: 6, marginTop: 17, width: '100%' }, action: { backgroundColor: TEAL, borderRadius: 14, minHeight: 48, paddingHorizontal: 17, alignItems: 'center', justifyContent: 'center', flex: 1 }, actionText: { color: '#FFF', fontSize: 15, fontWeight: '800' }, secondaryAction: { backgroundColor: '#FFF', borderWidth: 1, borderColor: '#C7D8D0' }, secondaryText: { color: TEAL }, disabled: { opacity: 0.45 }, notice: { color: MUTED, fontSize: 12, textAlign: 'center', marginTop: 14, lineHeight: 18 },
  card: { backgroundColor: '#FFF', borderRadius: 20, padding: 18, borderWidth: 1, borderColor: '#E7ECE8' }, cardTitle: { color: INK, fontSize: 18, fontWeight: '800' }, help: { color: MUTED, fontSize: 12, lineHeight: 18, marginTop: 5, marginBottom: 10 }, toggleRow: { minHeight: 52, flexDirection: 'row', alignItems: 'center', borderTopWidth: 1, borderTopColor: '#EDF1EE', gap: 10 }, toggleLabel: { color: INK, fontSize: 14, fontWeight: '700', flex: 1 }, toggle: { width: 42, height: 24, borderRadius: 12, backgroundColor: '#C9D2CD', padding: 3, justifyContent: 'center' }, toggleOn: { backgroundColor: TEAL }, toggleKnob: { width: 18, height: 18, borderRadius: 9, backgroundColor: '#FFF' }, toggleKnobOn: { alignSelf: 'flex-end' }, toggleState: { color: MUTED, width: 30, fontSize: 12 }, toggleStateOn: { color: TEAL, fontWeight: '800' }, volumeRow: { flexDirection: 'row', alignItems: 'center', minHeight: 47, paddingLeft: 12, borderTopWidth: 1, borderTopColor: '#F0F3F1', gap: 8 }, volumeTitle: { color: INK, fontSize: 12, fontWeight: '700' }, volumeValue: { color: MUTED, fontSize: 11, marginTop: 2 }, stepButton: { width: 36, height: 36, borderRadius: 12, backgroundColor: '#EAF3EF', alignItems: 'center', justifyContent: 'center' }, stepText: { color: TEAL, fontSize: 22, fontWeight: '700', lineHeight: 25 }, disclaimer: { color: MUTED, fontSize: 11, textAlign: 'center', marginTop: 16 }, loadingNote: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12, padding: 12 }, loadingText: { color: MUTED, fontSize: 11, flex: 1, lineHeight: 16 },
},{"title":"title","subtitle":"body","back":"back","backText":"backLabel","sessionCard":"surface","sessionTitle":"secondaryText","card":"surface","action":"primary","actionText":"primaryText","secondaryAction":"secondary","secondaryText":"secondaryText","filter":"tab","help":"caption","disclaimer":"caption"}));
