import React, { useEffect, useRef, useState } from 'react';
import { AppState, Pressable, ScrollView, Text, TextInput } from 'react-native';
import { colors, minimumTouch, radii, spacing, typography } from '../design/tokens';
import { identityName } from './canonical/src/data/courseIdentity';
import { initialFilters, type DiscoveryCourse, type TeeCourseDiscoveryProvider } from './canonical/src/domain/teeTimes/types';
import type { LocalCourseCard } from './fieldRound';
import { CourseThumbnail } from './memberCourses/CourseThumbnail';
import { FallbackScorecard } from './satellite/FallbackScorecard';
import { golfbertPreviewCourses, readGolfbertPreviewCard } from './satellite/golfbertPreview';

type PreviewCourse = typeof golfbertPreviewCourses[number];
type RoundCourse = { name: string; card?: LocalCourseCard };
type SearchState = { courses: DiscoveryCourse[]; status: 'idle' | 'loading' | 'done'; error?: string; nextOffset?: number };

function RoundOption({ title, onPress, disabled, children }: React.PropsWithChildren<{
  title: string; onPress: () => void; disabled?: boolean;
}>) {
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled}
    onPress={onPress} style={{ minHeight: minimumTouch, padding: spacing.sm, borderRadius: radii.control,
      backgroundColor: disabled ? colors.mist : colors.surface, borderWidth: 1, borderColor: colors.gold,
      flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
    {children}
    <Text style={{ ...typography.action, flex: 1, color: colors.forest }}>{title}</Text>
  </Pressable>;
}

export function SoulGolfNewRound({ provider, memberId, sessionCurrent, onBack, onSelected }: {
  provider: TeeCourseDiscoveryProvider; memberId: string; sessionCurrent: () => boolean;
  onBack: () => void; onSelected: (course: RoundCourse) => void;
}) {
  const [name, setName] = useState('');
  const [location, setLocation] = useState('');
  const [selected, setSelected] = useState<{ preview: PreviewCourse } | { directory: DiscoveryCourse }>();
  const [search, setSearch] = useState<SearchState>({ courses: [], status: 'idle' });
  const [teeLoading, setTeeLoading] = useState(false);
  const [teeError, setTeeError] = useState('');
  const request = useRef<AbortController | null>(null);
  const teeRequest = useRef<AbortController | null>(null);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'background') {
        request.current?.abort();
        teeRequest.current?.abort();
        setSearch(previous => previous.status === 'loading' ? { ...previous, status: 'idle' } : previous);
        setTeeLoading(false);
      }
    });
    return () => { subscription.remove(); request.current?.abort(); teeRequest.current?.abort(); };
  }, []);
  const resetSearch = () => {
    request.current?.abort();
    setSearch({ courses: [], status: 'idle' });
  };
  const findCourses = async (more = false) => {
    if (search.status === 'loading' || (!name.trim() && !location.trim())) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setSearch(previous => ({ courses: more ? previous.courses : [], status: 'loading' }));
    try {
      const result = await provider.search({ ...initialFilters(), courseName: name, location },
        controller.signal, more ? search.nextOffset : 0);
      if (controller.signal.aborted || !sessionCurrent()) return;
      setSearch(previous => ({
        courses: [...new Map([...previous.courses, ...result.courses].map(course => [course.key, course])).values()],
        status: 'done', error: result.failure, nextOffset: result.nextOffset,
      }));
    } catch (error) {
      if (!controller.signal.aborted && sessionCurrent()) {
        setSearch(previous => ({ courses: previous.courses, status: 'done',
          error: error instanceof Error ? error.message : 'Course search is unavailable.' }));
      }
    }
  };
  const choosePreviewTee = async (course: PreviewCourse, teeName: string) => {
    if (teeRequest.current && !teeRequest.current.signal.aborted) return;
    const controller = new AbortController();
    teeRequest.current = controller;
    setTeeLoading(true);
    setTeeError('');
    try {
      const card = await readGolfbertPreviewCard(course.id, teeName);
      if (!controller.signal.aborted && sessionCurrent()) onSelected({ name: card.courseName, card });
    } catch {
      if (!controller.signal.aborted && sessionCurrent()) setTeeError('The selected tee could not be loaded. Try again or start with manual scoring.');
    } finally {
      if (teeRequest.current === controller) {
        teeRequest.current = null;
        if (!controller.signal.aborted) setTeeLoading(false);
      }
    }
  };
  const inputStyle = { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.gold,
    borderRadius: radii.control, minHeight: minimumTouch, color: colors.ink, paddingHorizontal: spacing.sm };
  const previewList = location.trim() ? [] : golfbertPreviewCourses.filter(course =>
    identityName(course.label).includes(identityName(name)));

  return <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: spacing.md, gap: spacing.sm, paddingBottom: 96 }}>
    <RoundOption title={selected ? '‹ Find a Course' : '‹ Rounds'} onPress={() => {
      if (!selected) { onBack(); return; }
      teeRequest.current?.abort();
      setTeeLoading(false);
      setTeeError('');
      setSelected(undefined);
    }} />
    <Text accessibilityRole="header" style={{ ...typography.title, color: colors.forest }}>
      {selected ? 'Choose a Tee' : 'Find a Course'}
    </Text>
    {selected ? <>
      <Text style={{ ...typography.section, color: colors.ink }}>
        {'preview' in selected ? selected.preview.label : selected.directory.name}
      </Text>
      {'preview' in selected ? <>
        {selected.preview.tees.map(tee => <RoundOption key={tee} title={tee + ' tee'} disabled={teeLoading}
          onPress={() => void choosePreviewTee(selected.preview, tee)} />)}
        {teeLoading && <Text accessibilityRole="progressbar">Loading tee…</Text>}
        {!!teeError && <Text accessibilityRole="alert" style={{ color: colors.error }}>{teeError}</Text>}
      </> : <FallbackScorecard course={selected.directory} memberId={memberId} showHoleList={false}
        unavailable="A verified tee scorecard is unavailable." onPlay={card => {
          if (sessionCurrent()) onSelected({ name: card.courseName, card });
        }} />}
      <RoundOption title="Start with manual scoring" disabled={teeLoading} onPress={() => {
        if (sessionCurrent()) onSelected({ name: 'preview' in selected ? selected.preview.label : selected.directory.name });
      }} />
    </> : <>
      <TextInput accessibilityLabel="Course name" placeholder="Course name" value={name} maxLength={120}
        onChangeText={value => { setName(value); resetSearch(); }} onSubmitEditing={() => void findCourses()} style={inputStyle} />
      <TextInput accessibilityLabel="ZIP, city, or state" placeholder="ZIP, city, or state" value={location} maxLength={120}
        onChangeText={value => { setLocation(value); resetSearch(); }} onSubmitEditing={() => void findCourses()} style={inputStyle} />
      <RoundOption title={search.status === 'loading' ? 'Searching…' : 'Search courses'}
        disabled={search.status === 'loading' || !name.trim() && !location.trim()} onPress={() => void findCourses()} />
      {previewList.map(course => <RoundOption key={course.id} title={course.label + ' · Hole maps'}
        onPress={() => { setSelected({ preview: course }); }} />)}
      {search.courses.map(course => <RoundOption key={course.key} title={[course.name, [course.city, course.state].filter(Boolean).join(', ')].filter(Boolean).join(' · ')}
        onPress={() => { setSelected({ directory: course }); }}>
        <CourseThumbnail course={course} active={false} />
      </RoundOption>)}
      {!!search.error && <Text accessibilityRole="alert" style={{ color: colors.error }}>{search.error}</Text>}
      {search.status === 'done' && !search.courses.length && !previewList.length &&
        <Text style={{ color: colors.muted }}>No matching courses. Try a course name, city and state, or ZIP.</Text>}
      {search.nextOffset !== undefined && <RoundOption title="Load more courses" onPress={() => void findCourses(true)} />}
      <RoundOption title="Enter a course manually" onPress={() => {
        if (sessionCurrent()) onSelected({ name: name.trim() });
      }} />
    </>}
  </ScrollView>;
}
