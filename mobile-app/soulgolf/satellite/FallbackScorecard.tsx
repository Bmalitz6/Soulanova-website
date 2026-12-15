import React, { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { supabase, supabaseProjectUrl } from '../../supabase';
import { colors, minimumTouch, spacing, typography } from '../../design/tokens';
import {golfbertPairSearch} from './golfbertPreview';
import {courseLayoutName} from '../memberCourses/courseSearchGroups';
import {normalizeUSStateCode} from '../canonical/src/data/courseDirectory';
import {scorecardRoundCourseId} from './reviewedRoundAerials';
import type { LocalCourseCard } from '../fieldRound';
import type { Coordinate } from '../canonical/src/domain/types';
import type { DiscoveryCourse } from '../canonical/src/domain/teeTimes/types';

type Tee = {
  group: string;
  name: string;
  courseRating: number | null;
  slopeRating: number | null;
  holes: { number: number; par: number; yards: number; handicap?: number | null }[];
};
type Scorecard = { tees: Tee[]; location?: Coordinate };
export type ScorecardSelection = (card: LocalCourseCard, location?: Coordinate) => void;

export function FallbackScorecard({ course, memberId, unavailable, onPlay, onCard, showHoleList = true }: { course: DiscoveryCourse; memberId?: string; unavailable: string; showHoleList?: boolean; onCard?: ScorecardSelection; onPlay?: (card:LocalCourseCard) => void }) {
  const [scorecard, setScorecard] = useState<Scorecard | null>(null);
  const [selected, setSelected] = useState(0);
  const [showTees, setShowTees] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<'loading'|'unavailable'|'missing'>();
  useEffect(() => {
    // Directory results may carry only a country search hint. The server
    // verifies the returned club, layout, city, state and country before use.
    const city = course.city.trim() || course.course?.city.trim();
    const region = course.state.trim() || course.course?.state.trim();
    const countryCode = (course.countryCode ?? course.course?.countryCode ??
      course.discoveryCountryCode ?? (region && normalizeUSStateCode(region) ? 'US' : ''))?.trim().toUpperCase();
    if (supabaseProjectUrl !== 'https://rhkaerduobytsmezllpe.supabase.co' ||
        !supabase || !memberId || !city || !region || countryCode !== 'US') return;
    const named = courseLayoutName(course.name);
    const clubName = named?.facility ?? course.name;
    const layout = named?.names.join('/') ?? course.name;
    const pair = golfbertPairSearch(course.name);
    const pairClubNames = pair ? [...new Set([pair.facility,
      pair.facility.replace(/ Golf Club$/i, ' Country Club')])] : [];
    const identities = pair
      ? [...pairClubNames.flatMap(clubName => [pair.names.join('/'),pair.names.join(' ')].map(layout => ({clubName,layout}))),
        {clubName: course.name, layout: course.name}]
      : [{clubName, layout}];
    const localities = [...new Set([city, course.booking?.city, ...(course.booking?.searchLocalities ?? [])]
      .filter((value): value is string => !!value))];
    const controller = new AbortController();
    const client = supabase;
    void (async () => {
      const session = await client.auth.getSession();
      if (controller.signal.aborted || session.data.session?.user.id !== memberId) return;
      setStatus('loading');
      for (const identity of identities) for (const locality of localities) {
        if (controller.signal.aborted || session.data.session?.user.id !== memberId) return;
        const result = await client.functions.invoke<{ scorecard: Scorecard | null }>('soulgolf-scorecard', {
          body: { ...identity, city: locality, region, country: countryCode },
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        if (result.error) {
          setStatus('unavailable');
          return;
        }
        if (!result.data?.scorecard?.tees.length) continue;
        const latest = await client.auth.getSession();
        if (!controller.signal.aborted && latest.data.session?.user.id === memberId) setScorecard(result.data.scorecard);
        return;
      }
      if (!controller.signal.aborted) setStatus('missing');
    })().catch(() => { if (!controller.signal.aborted) setStatus('unavailable'); });
    return () => controller.abort();
  }, [course, memberId, attempt]);

  const tee = scorecard?.tees[selected];
  const courseId = scorecardRoundCourseId(course);
  useEffect(() => {
    if (tee) onCard?.({courseId,courseName:course.name,teeName:tee.name+' · '+tee.group,holes:tee.holes}, scorecard?.location);
  }, [tee,onCard,courseId,course.name,scorecard?.location]);
  if (!scorecard || !tee) {
    if (status === 'loading') return <Text accessibilityLiveRegion="polite" style={{...typography.caption,color:colors.muted}}>
      Checking for a tee card…
    </Text>;
    if (status === 'unavailable') return <Pressable accessibilityRole="button" onPress={() => setAttempt(value => value + 1)}>
      <Text style={{...typography.caption,color:colors.muted}}>Scorecard service unavailable · Retry</Text>
    </Pressable>;
    return unavailable ? <Text style={{ ...typography.body, color: colors.muted }}>{unavailable}</Text> : null;
  }
  const teeLabel = (card: Tee) => [card.name,
    card.group === 'female' ? 'Women' : card.group === 'male' ? 'Men' : card.group].filter(Boolean).join(' · ');
  const details = [
    tee.holes.reduce((total,hole)=>total+hole.yards,0).toLocaleString('en-US') + ' yd',
    tee.courseRating != null ? 'Rating ' + tee.courseRating : null,
    tee.slopeRating != null ? 'Slope ' + tee.slopeRating : null,
  ].filter(Boolean).join(' · ');
  return <View style={{ gap: spacing.xs, paddingVertical: spacing.sm }}>
    <Pressable accessibilityRole="button" accessibilityState={{expanded:showTees}}
      accessibilityLabel={'Choose tee, current tee ' + teeLabel(tee)} onPress={() => setShowTees(value => !value)}
      style={{minHeight:minimumTouch,justifyContent:'center',paddingHorizontal:spacing.sm,
        borderWidth:1,borderColor:colors.forest,borderRadius:8,backgroundColor:colors.surface}}>
      <Text style={{...typography.action,color:colors.forest}}>{teeLabel(tee)} tees {showTees ? '⌃' : '⌄'}</Text>
    </Pressable>
    {showTees && <View style={{ gap: spacing.xs }}>
      {scorecard.tees.map((card,index) =>
        <Pressable key={index} accessibilityRole="button" accessibilityState={{selected:index===selected}}
          onPress={() => {setSelected(index);setShowTees(false);}}
          style={{minHeight:minimumTouch,justifyContent:'center',paddingHorizontal:spacing.sm,borderRadius:8,
            backgroundColor:index===selected?colors.forest:colors.mist}}>
          <Text style={{...typography.body,color:index===selected?colors.surface:colors.forest}}>{teeLabel(card)}</Text>
        </Pressable>)}
    </View>}
    <Text style={{...typography.caption,color:colors.muted}}>{details} · GolfCourseAPI</Text>
    {onPlay && <Pressable accessibilityRole="button"
      onPress={() => onPlay({courseId:scorecardRoundCourseId(course),courseName:course.name,teeName:tee.name+' · '+tee.group,holes:tee.holes})}
      style={{minHeight:48,padding:spacing.md,borderRadius:8,backgroundColor:colors.forest}}>
      <Text style={{...typography.action,color:colors.surface}}>Play this tee</Text>
    </Pressable>}
    {showHoleList && tee.holes.map(hole => <Text key={hole.number} style={{ color: colors.ink }}>
      Hole {hole.number} · Par {hole.par} · {hole.yards} yd
    </Text>)}
  </View>;
}
