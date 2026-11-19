import { premiumStyles } from '../design/styles';
import React, { useEffect, useState } from 'react';
import { SafeAreaView, ScrollView, StatusBar, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { VideoView, useVideoPlayer } from 'expo-video';
import VideoOutputControls from '../VideoOutputControls';
import { usePauseWorkoutOnAppExit } from '../workoutAppLifecycle';
import { FOUNDATIONS_MOVEMENTS, FOUNDATIONS_VIDEO_URL, TAI_CHI_LESSONS, TaiChiLesson, taiChiVideoUrl } from '../libraryAssets';

const TEAL = '#086B63';
const INK = '#173238';
const MUTED = '#71827B';
const BG = '#F7F8F5';

export default function TaiChiScreen({ onBack }: { onBack: () => void }) {
  const [foundations, setFoundations] = useState(false);
  const [lesson, setLesson] = useState<TaiChiLesson | null>(null);
  if (foundations) return <TaiChiPlayer key="foundations" title="Beginner Tai Chi Foundations" subtitle="10 minutes · Benjamin narration" url={FOUNDATIONS_VIDEO_URL} isFoundations onBack={() => setFoundations(false)} />;
  if (lesson) return <TaiChiPlayer key={lesson.id} title={lesson.title} subtitle={`${lesson.duration} · Benjamin narration included`} url={taiChiVideoUrl(lesson.file)} isFoundations={false} onBack={() => setLesson(null)} />;

  return <SafeAreaView style={styles.safe}><StatusBar barStyle="dark-content" /><ScrollView contentContainerStyle={styles.container}>
    <Header onBack={onBack} backLabel="Home" /><Text style={styles.eyebrow}>SOULANOVA · MINDFUL MOVEMENT</Text><Text style={styles.title}>Tai Chi Library</Text><Text style={styles.subtitle}>Published instructor-led lessons and the complete 10-minute beginner class.</Text>
    <TouchableOpacity activeOpacity={0.85} onPress={() => setFoundations(true)} style={styles.featured}>
      <View style={styles.featuredIcon}><Ionicons name="infinite-outline" size={28} color={TEAL} /></View><Text style={styles.tag}>10-MINUTE COMPLETE CLASS</Text><Text style={styles.cardTitle}>Beginner Tai Chi Foundations</Text><Text style={styles.cardText}>Five beginner movements · Benjamin narration · continuous countdown</Text><View style={styles.openRow}><Text style={styles.openText}>Start class</Text><Ionicons name="arrow-forward-circle" size={25} color={TEAL} /></View>
    </TouchableOpacity>
    <Text style={styles.sectionTitle}>Free Library</Text><Text style={styles.sectionHint}>Seven approved two-minute lessons. Full body framing is preserved with fit-to-screen playback.</Text>
    {TAI_CHI_LESSONS.map(item => <TouchableOpacity key={item.id} onPress={() => setLesson(item)} style={styles.lesson} activeOpacity={0.8}><View style={styles.lessonId}><Text style={styles.lessonIdText}>{item.id}</Text></View><View style={{ flex: 1 }}><Text style={styles.lessonTitle}>{item.title}</Text><Text style={styles.lessonSub}>{item.subtitle}</Text></View><Text style={styles.duration}>{item.duration}</Text><Ionicons name="play-circle" size={26} color={TEAL} /></TouchableOpacity>)}
    <Text style={styles.footer}>Media streams from Soulanova’s published library. A network connection is required.</Text>
  </ScrollView></SafeAreaView>;
}

function TaiChiPlayer({ title, subtitle, url, isFoundations, onBack }: { title: string; subtitle: string; url: string; isFoundations: boolean; onBack: () => void }) {
  const player = useVideoPlayer(url, instance => { instance.allowsExternalPlayback = true; instance.timeUpdateEventInterval = 1; instance.keepScreenOnWhilePlaying = true; });
  const [time, setTime] = useState(0);
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [duration, setDuration] = useState(0);

  usePauseWorkoutOnAppExit(() => player.pause());

  useEffect(() => {
    const tick = player.addListener('timeUpdate', event => setTime(event.currentTime));
    const state = player.addListener('statusChange', event => {
      setStatus(event.status);
      setError(event.error ? 'This video could not be loaded. Check your connection and try again.' : null);
      if (event.status === 'readyToPlay') setDuration(player.duration);
    });
    const playingListener = player.addListener('playingChange', event => setPlaying(event.isPlaying));
    const ended = player.addListener('playToEnd', () => { setPlaying(false); setTime(player.duration); });
    return () => { tick.remove(); state.remove(); playingListener.remove(); ended.remove(); player.pause(); };
  }, [player]);

  const progress = isFoundations ? getFoundationProgress(time) : null;
  const activeIndex = progress?.activeIndex ?? -1;
  const percent = duration > 0 ? Math.min(1, time / duration) : 0;
  const clock = (seconds: number) => `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

  return <SafeAreaView style={styles.safe}><StatusBar barStyle="dark-content" /><ScrollView contentContainerStyle={styles.playerContainer}>
    <Header onBack={onBack} backLabel="Tai Chi Library" /><Text style={styles.eyebrow}>{isFoundations ? 'GUIDED CLASS' : 'FREE LIBRARY LESSON'}</Text><Text style={styles.title}>{title}</Text><Text style={styles.subtitle}>{subtitle}</Text>
    <View style={styles.videoFrame}>
      <VideoView style={styles.video} player={player} contentFit="contain" nativeControls fullscreenOptions={{ enable: true }} />
      {status === 'loading' ? <View pointerEvents="none" style={styles.videoOverlay}><Text style={styles.overlayText}>Loading published video…</Text></View> : null}
      {error ? <View style={styles.videoOverlay}><Text style={styles.errorText}>{error}</Text><TouchableOpacity style={styles.retry} onPress={() => { setError(null); player.replace(url); }}><Text style={styles.retryText}>Retry</Text></TouchableOpacity></View> : null}
    </View>
    <VideoOutputControls player={player} />
    <View style={styles.controls}><TouchableOpacity onPress={() => { if (playing) player.pause(); else { setError(null); player.play(); } }} style={styles.playButton}><Ionicons name={playing ? 'pause' : 'play'} size={21} color="#FFF" /><Text style={styles.playText}>{playing ? 'Pause' : time > 0 && time < duration ? 'Resume' : 'Play'}</Text></TouchableOpacity><Text style={styles.timeText}>{clock(time)}{duration > 0 ? ` / ${clock(duration)}` : ''}</Text></View>
    <View style={styles.progressTrack}><View style={[styles.progressFill, { width: `${Math.round(percent * 100)}%` }]} /></View>
    {isFoundations ? <>
      <View style={styles.timerNotice}><Ionicons name="time-outline" size={18} color={TEAL} /><Text style={styles.timerNoticeText}>One continuous countdown is already included in this approved video.</Text></View>
      {progress?.transition ? <View style={styles.upNext}><Text style={styles.upNextLabel}>TRANSITION · UP NEXT</Text><Text style={styles.upNextTitle}>{progress.nextName ?? 'Closing bow'}</Text><Text style={styles.upNextNote}>The next movement becomes active when its practice begins.</Text></View> : null}
      <View style={styles.playlist}><Text style={styles.sectionTitle}>Movement playlist</Text>{FOUNDATIONS_MOVEMENTS.map((item, index) => {
        const done = time >= item.end;
        const active = activeIndex === index;
        const upcoming = progress?.nextIndex === index && !active;
        return <View key={item.id} style={[styles.movement, active && styles.movementActive, done && styles.movementDone]}><View style={[styles.movementNumber, done && styles.doneNumber, active && styles.activeNumber]}><Text style={[styles.numberText, (active || done) && styles.numberTextOn]}>{done ? '✓' : String(index + 1)}</Text></View><View style={{ flex: 1 }}><Text style={styles.movementTitle}>{item.name}</Text><Text style={styles.movementTime}>{clock(item.start)}–{clock(item.end)} practice</Text></View>{active ? <Text style={styles.stateActive}>NOW</Text> : upcoming ? <Text style={styles.stateNext}>UP NEXT</Text> : done ? <Text style={styles.stateDone}>DONE</Text> : null}</View>;
      })}</View>
    </> : <Text style={styles.note}>Benjamin narration and movement audio are included in this published lesson.</Text>}
  </ScrollView></SafeAreaView>;
}

function getFoundationProgress(time: number) {
  const activeIndex = FOUNDATIONS_MOVEMENTS.findIndex(item => time >= item.start && time < item.end);
  const nextIndex = FOUNDATIONS_MOVEMENTS.findIndex(item => item.start > time);
  const lastEnded = [...FOUNDATIONS_MOVEMENTS].reverse().find(item => time >= item.end);
  const next = nextIndex >= 0 ? FOUNDATIONS_MOVEMENTS[nextIndex] : null;
  return { activeIndex, nextIndex: nextIndex >= 0 ? nextIndex : null, nextName: next?.name ?? null, transition: activeIndex < 0 && time >= 112 && time < 592, lastEnded: lastEnded?.id ?? null };
}

function Header({ onBack, backLabel }: { onBack: () => void; backLabel: string }) {
  return <View style={styles.header}><TouchableOpacity style={styles.back} onPress={onBack}><Ionicons name="arrow-back" size={19} color={TEAL} /><Text style={styles.backText}>{backLabel}</Text></TouchableOpacity><Text style={styles.brand}>SOULANOVA</Text></View>;
}

const styles = StyleSheet.create(premiumStyles({
  safe: { flex: 1, backgroundColor: BG }, container: { padding: 20, paddingBottom: 40 }, playerContainer: { padding: 16, paddingBottom: 40 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 26 }, back: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 40 }, backText: { color: TEAL, fontSize: 13, fontWeight: '700' }, brand: { color: TEAL, fontSize: 12, fontWeight: '900', letterSpacing: 2 }, eyebrow: { color: TEAL, fontSize: 10, fontWeight: '800', letterSpacing: 1.8, marginBottom: 8 }, title: { color: INK, fontSize: 27, lineHeight: 33, fontWeight: '800' }, subtitle: { color: MUTED, fontSize: 13, lineHeight: 19, marginTop: 7, marginBottom: 18 },
  featured: { backgroundColor: '#E7F0EB', borderColor: '#D8E8E0', borderWidth: 1, borderRadius: 22, padding: 18, marginBottom: 27 }, featuredIcon: { width: 52, height: 52, backgroundColor: '#FFF', borderRadius: 17, alignItems: 'center', justifyContent: 'center', marginBottom: 14 }, tag: { color: TEAL, fontSize: 9, fontWeight: '900', letterSpacing: 1.3 }, cardTitle: { color: INK, fontSize: 20, fontWeight: '800', marginTop: 7 }, cardText: { color: MUTED, fontSize: 13, lineHeight: 19, marginTop: 7 }, openRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: '#D1E0D8', paddingTop: 14, marginTop: 14 }, openText: { color: TEAL, fontSize: 15, fontWeight: '800' }, sectionTitle: { color: INK, fontSize: 20, fontWeight: '800' }, sectionHint: { color: MUTED, fontSize: 12, lineHeight: 18, marginVertical: 8 }, lesson: { backgroundColor: '#FFF', minHeight: 73, borderRadius: 17, marginBottom: 10, padding: 12, borderWidth: 1, borderColor: '#E6ECE8', flexDirection: 'row', alignItems: 'center', gap: 10 }, lessonId: { width: 39, height: 39, borderRadius: 13, backgroundColor: '#E8F2ED', alignItems: 'center', justifyContent: 'center' }, lessonIdText: { color: TEAL, fontWeight: '900', fontSize: 12 }, lessonTitle: { color: INK, fontSize: 14, fontWeight: '800' }, lessonSub: { color: MUTED, fontSize: 10, marginTop: 4 }, duration: { color: MUTED, fontSize: 10, fontWeight: '700' }, footer: { color: MUTED, fontSize: 11, lineHeight: 17, textAlign: 'center', marginTop: 12 },
  videoFrame: { width: '100%', aspectRatio: 16 / 9, backgroundColor: '#142321', borderRadius: 16, overflow: 'hidden' }, video: { width: '100%', height: '100%' }, videoOverlay: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(15,30,28,0.78)', alignItems: 'center', justifyContent: 'center', padding: 22 }, overlayText: { color: '#FFF', fontSize: 13, fontWeight: '700' }, errorText: { color: '#FFF', fontSize: 13, textAlign: 'center', lineHeight: 19 }, retry: { backgroundColor: '#FFF', borderRadius: 12, marginTop: 13, paddingVertical: 9, paddingHorizontal: 18 }, retryText: { color: TEAL, fontWeight: '800' }, controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 12 }, playButton: { flexDirection: 'row', alignItems: 'center', gap: 7, backgroundColor: TEAL, borderRadius: 13, paddingHorizontal: 17, minHeight: 44 }, playText: { color: '#FFF', fontSize: 14, fontWeight: '800' }, timeText: { color: INK, fontWeight: '700', fontSize: 12, fontVariant: ['tabular-nums'] }, progressTrack: { height: 4, backgroundColor: '#D9E3DE', borderRadius: 2, overflow: 'hidden', marginTop: 12 }, progressFill: { height: 4, backgroundColor: TEAL },
  timerNotice: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#E8F2ED', borderRadius: 13, padding: 12, marginTop: 15 }, timerNoticeText: { color: INK, fontSize: 11, lineHeight: 16, flex: 1 }, upNext: { backgroundColor: '#F0F4F1', padding: 14, borderRadius: 15, marginTop: 12 }, upNextLabel: { color: TEAL, fontSize: 9, fontWeight: '900', letterSpacing: 1.2 }, upNextTitle: { color: INK, fontSize: 15, fontWeight: '800', marginTop: 4 }, upNextNote: { color: MUTED, fontSize: 10, marginTop: 4 }, playlist: { backgroundColor: '#FFF', borderRadius: 19, padding: 15, marginTop: 16, borderWidth: 1, borderColor: '#E7ECE8' }, movement: { minHeight: 54, flexDirection: 'row', alignItems: 'center', gap: 10, borderTopWidth: 1, borderTopColor: '#F0F3F1', paddingVertical: 8 }, movementActive: { backgroundColor: '#EFF6F2', marginHorizontal: -8, paddingHorizontal: 8, borderRadius: 12 }, movementDone: { opacity: 0.72 }, movementNumber: { width: 30, height: 30, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: '#EDF1EF' }, activeNumber: { backgroundColor: TEAL }, doneNumber: { backgroundColor: '#DCEBE3' }, numberText: { color: MUTED, fontSize: 11, fontWeight: '900' }, numberTextOn: { color: TEAL }, movementTitle: { color: INK, fontSize: 12, fontWeight: '800' }, movementTime: { color: MUTED, fontSize: 10, marginTop: 3 }, stateActive: { color: TEAL, fontSize: 8, fontWeight: '900', letterSpacing: 1 }, stateNext: { color: '#8B7040', fontSize: 8, fontWeight: '900', letterSpacing: 0.7 }, stateDone: { color: '#6B8175', fontSize: 8, fontWeight: '900' }, note: { color: MUTED, fontSize: 11, lineHeight: 17, marginTop: 14 },
},{"title":"title","subtitle":"body","back":"back","backText":"backLabel","sectionTitle":"section","lesson":"surface","lessonTitle":"secondaryText","featured":"softSurface","playlist":"surface","playButton":"primary","playText":"primaryText","footer":"caption"}));
