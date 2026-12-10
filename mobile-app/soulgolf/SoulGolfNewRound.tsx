import { normalizeUSStateCode } from './canonical/src/data/courseDirectory';
import React, { useEffect, useRef, useState } from 'react';
import { AppState, Pressable, ScrollView, Text, TextInput } from 'react-native';
import { colors, minimumTouch, radii, spacing, typography } from '../design/tokens';
import { identityName } from './canonical/src/data/courseIdentity';
import { initialFilters, type DiscoveryCourse, type TeeCourseDiscoveryProvider } from './canonical/src/domain/teeTimes/types';
import type { LocalCourseCard } from './fieldRound';
import { CourseThumbnail } from './memberCourses/CourseThumbnail';
import { FallbackScorecard } from './satellite/FallbackScorecard';
import { golfbertPreviewCourses, readGolfbertTeeCards, searchGolfbertCourses, type GolfbertSearchCourse } from './satellite/golfbertPreview';

type PreviewCourse = Pick<GolfbertSearchCourse, 'id' | 'label'>;
type RoundCourse = { name: string; card?: LocalCourseCard };
type SearchState = { courses: DiscoveryCourse[]; golfbert?: GolfbertSearchCourse[]; status: 'idle' | 'loading' | 'done'; error?: string; nextOffset?: number };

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

export function SoulGolfNewRound({ provider, memberId, sessionCurrent, onBack, onSelected, backTitle = '‹ Rounds' }: {
  provider: TeeCourseDiscoveryProvider; memberId: string; sessionCurrent: () => boolean;
  backTitle?: string; onBack: () => void; onSelected: (course: RoundCourse) => void;
}) {
  const [name, setName] = useState('');
  const [location, setLocation] = useState('');
  const [selected, setSelected] = useState<{ preview: PreviewCourse } | { directory: DiscoveryCourse }>();
  const [search, setSearch] = useState<SearchState>({ courses: [], status: 'idle' });
  const [teeLoading, setTeeLoading] = useState(false);
  const [teeCards, setTeeCards] = useState<LocalCourseCard[]>([]);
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
    setSearch(previous => ({ courses: more ? previous.courses : [], golfbert: more ? previous.golfbert : undefined, status: 'loading' }));
    try {
      const [directory, mapped] = await Promise.allSettled([
        provider.search({ ...initialFilters(), courseName: name, location }, controller.signal, more ? search.nextOffset : 0),
        !more && name.trim().length >= 3 ? searchGolfbertCourses(name.trim(), controller.signal) : Promise.resolve([]),
      ]);
      if (controller.signal.aborted || !sessionCurrent()) return;
      if (directory.status === 'rejected' && mapped.status === 'rejected') throw directory.reason;
      const result = directory.status === 'fulfilled' ? directory.value : undefined;
      setSearch(previous => ({
        courses: [...new Map([...previous.courses, ...(result?.courses ?? [])].map(course => [course.key, course])).values()],
        golfbert: more ? previous.golfbert : mapped.status === 'fulfilled' ? mapped.value : [],
        status: 'done', error: result?.failure ?? (mapped.status === 'rejected' ? 'Golfbert search is unavailable.' : undefined),
        nextOffset: result?.nextOffset,
      }));
    } catch (error) {
      if (!controller.signal.aborted && sessionCurrent()) {
        setSearch(previous => ({ courses: previous.courses, status: 'done',
          error: error instanceof Error ? error.message : 'Course search is unavailable.' }));
      }
    }
  };
  const choosePreviewCourse = async (course: PreviewCourse) => {
    teeRequest.current?.abort();
    const controller = new AbortController();
    teeRequest.current = controller;
    setSelected({ preview: course });
    setTeeCards([]);
    setTeeLoading(true);
    setTeeError('');
    try {
      const cards = await readGolfbertTeeCards(course.id, controller.signal);
      if (!controller.signal.aborted && sessionCurrent()) {
        setTeeCards(cards);
        if (!cards.length) setTeeError('A complete Golfbert scorecard is unavailable.');
      }
    } catch {
      if (!controller.signal.aborted && sessionCurrent()) setTeeError('Golfbert tee choices could not be loaded.');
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

  const place = identityName(location);
  const [typedCity, typedState] = location.split(',').map(value=>value.trim());
  const region = normalizeUSStateCode(typedState ?? typedCity);
  const mappedResults = (search.golfbert ?? []).filter(course => !place ||
    (typedState ? identityName(course.city)===identityName(typedCity) && normalizeUSStateCode(course.state)===region
      : [course.city,course.state,course.zip].some(value=>identityName(value)===place) ||
        !!region && normalizeUSStateCode(course.state)===region));
  const matchingGolfbert = (course: DiscoveryCourse, candidates: GolfbertSearchCourse[]) => {
    const matches = candidates.filter(row=>identityName(course.name)===identityName(row.label) &&
      !!row.city && !!row.state && identityName(course.city)===identityName(row.city) &&
      normalizeUSStateCode(course.state)===normalizeUSStateCode(row.state) &&
      (!course.zip||!row.zip||course.zip.slice(0,5)===row.zip.slice(0,5)));
    return matches.length===1?matches[0]:undefined;
  };
  const chooseDirectoryCourse = async (course: DiscoveryCourse) => {
    const listedMatch=matchingGolfbert(course,mappedResults);
    if(listedMatch){await choosePreviewCourse(listedMatch);return;}
    teeRequest.current?.abort();
    const controller=new AbortController();
    teeRequest.current=controller;
    setSelected({directory:course});
    setTeeLoading(true);
    setTeeError('');
    try {
      const candidates=await searchGolfbertCourses(course.name,controller.signal);
      if(controller.signal.aborted||!sessionCurrent())return;
      const match=matchingGolfbert(course,candidates);
      if(match)await choosePreviewCourse(match);
    } catch {
      // The independent directory scorecard remains available if Golfbert is unreachable.
    } finally {
      if(teeRequest.current===controller){
        teeRequest.current=null;
        if(!controller.signal.aborted)setTeeLoading(false);
      }
    }
  };

  return <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: spacing.md, gap: spacing.sm, paddingBottom: 96 }}>
    <RoundOption title={selected ? '‹ Find a Course' : backTitle} onPress={() => {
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
        {teeCards.map(card => <RoundOption key={card.teeName} title={card.teeName + ' tee'}
          onPress={() => { if(sessionCurrent()) onSelected({name:card.courseName,card}); }} />)}
        {teeLoading && <Text accessibilityRole="progressbar">Loading tee…</Text>}
        {!!teeError && <Text accessibilityRole="alert" style={{ color: colors.error }}>{teeError}</Text>}
      </> : teeLoading ? <Text accessibilityRole="progressbar">Checking for a Golfbert match…</Text> : <FallbackScorecard course={selected.directory} memberId={memberId} showHoleList={false}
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
        onPress={() => void choosePreviewCourse(course)} />)}
      {mappedResults.filter(course=>!previewList.some(saved=>saved.id===course.id)).map(course=>
        <RoundOption key={'golfbert:'+course.id} title={[course.label,[course.city,course.state].filter(Boolean).join(', '),'Golfbert'].filter(Boolean).join(' · ')}
          onPress={() => void choosePreviewCourse(course)} />)}
      {search.courses.map(course => <RoundOption key={course.key} title={[course.name, [course.city, course.state].filter(Boolean).join(', ')].filter(Boolean).join(' · ')}
        onPress={() => void chooseDirectoryCourse(course)}>
        <CourseThumbnail course={course} active={false} />
      </RoundOption>)}
      {!!search.error && <Text accessibilityRole="alert" style={{ color: colors.error }}>{search.error}</Text>}
      {search.status === 'done' && !search.courses.length && !previewList.length && !mappedResults.length &&
        <Text style={{ color: colors.muted }}>No matching courses. Try a course name, city and state, or ZIP.</Text>}
      {search.nextOffset !== undefined && <RoundOption title="Load more courses" onPress={() => void findCourses(true)} />}
      <RoundOption title="Enter a course manually" onPress={() => {
        if (sessionCurrent()) onSelected({ name: name.trim() });
      }} />
    </>}
  </ScrollView>;
}
