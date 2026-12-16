import {memberOpenGolf as openGolf} from '../memberOpenGolf';
import {productionGolfEnabled} from '../internalTestFlightPolicy';
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { supabase, supabaseProjectUrl } from '../../supabase';
import { colors, minimumTouch, spacing, typography } from '../../design/tokens';
import {RoundStartButton,TeeBoxInstruction,TeeBoxPicker,TeeBoxesLoading,roundSetupStyle} from './TeeRoundControls';
import {golfbertPairSearch} from './golfbertPreview';
import {courseLayoutName} from '../memberCourses/courseSearchGroups';
import {normalizeUSStateCode} from '../canonical/src/data/courseDirectory';
import {openGolfAttribution} from '../canonical/src/data/openGolf';
import {teeKey} from '../canonical/src/data/courseFacts';
import {openGolfCourseId} from './openGolfHoleDiagrams';
import {scorecardRoundCourseId} from './reviewedRoundAerials';
import type { ScorecardIdentity } from './reviewedHoleThumbnails';
import type { LocalCourseCard } from '../fieldRound';
import type { Coordinate,Hole } from '../canonical/src/domain/types';
import type { DiscoveryCourse } from '../canonical/src/domain/teeTimes/types';

type Tee = {
  group: string;
  provider?:'OpenGolfAPI';
  name: string;
  courseRating: number | null;
  slopeRating: number | null;
  totalYards?:number;
  holes: { number: number; par: number; yards?: number; handicap?: number | null }[];
};
type Scorecard = ScorecardIdentity & { tees: Tee[]; location?: Coordinate;mapTees?:readonly {holes:LocalCourseCard['holes']}[] };
export type ScorecardSelection = (card: LocalCourseCard, location?: Coordinate, confirmed?:boolean, identity?:Scorecard) => void;

export function FallbackScorecard({ course, memberId, unavailable, onPlay, onCard, onPublicHoles, confirmedTeeName, showHoleList = true, alternateScorecard }: { course: DiscoveryCourse; memberId?: string; unavailable: string; confirmedTeeName?: string; showHoleList?: boolean; alternateScorecard?: (imageryOnly: boolean, retryScorecard?:()=>void) => React.ReactNode; onCard?: ScorecardSelection; onPublicHoles?:(holes:readonly Hole[])=>void; onPlay?: (card:LocalCourseCard) => void }) {
  const [scorecard, setScorecard] = useState<Scorecard | null>(null);
  const [selected, setSelected] = useState<Tee>();
  const [showTees, setShowTees] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<'unavailable'|'missing'>();
  // Directory results may carry only a country hint. The server verifies the
  // returned club, layout and locality before using its scorecard.
  const city = course.city.trim() || course.course?.city.trim();
  const region = course.state.trim() || course.course?.state.trim();
  const countryCode = (course.countryCode ?? course.course?.countryCode ??
    course.discoveryCountryCode ?? (region && normalizeUSStateCode(region) ? 'US' : ''))?.trim().toUpperCase();
  const lookupAvailable = !!((productionGolfEnabled || supabaseProjectUrl === 'https://rhkaerduobytsmezllpe.supabase.co') &&
    supabase && memberId && city && region && countryCode === 'US');
  useEffect(() => {
    if (!lookupAvailable || !supabase) return;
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
    const readPublicCard=async()=>{
      const directoryCourse=course.course??(course.source==='course-api'
        ?await openGolf.detailForSavedCourse(course,controller.signal).catch(()=>null):null);
      return directoryCourse&&await openGolf.playableScorecard(directoryCourse,controller.signal,holes=>{
        if(!controller.signal.aborted)onPublicHoles?.(holes);
      }).catch(()=>null);
    };
    void (async () => {
      const session = await client.auth.getSession();
      if (controller.signal.aborted) return;
      if (session.error || session.data.session?.user.id !== memberId) {setStatus('missing');return;}
      let primaryUnavailable=false;
      primaryLookup: for (const identity of identities) for (const locality of localities) {
        if (controller.signal.aborted || session.data.session?.user.id !== memberId) return;
        const result = await client.functions.invoke<{ scorecard: Scorecard | null }>('soulgolf-scorecard', {
          body: { ...identity, city: locality, region, country: countryCode },
          signal: controller.signal, timeout: 12_000,
        });
        if (controller.signal.aborted) return;
        if (result.error) {
          if(result.error.context?.status===401||result.error.context?.status===403){
            setStatus('unavailable');
            return;
          }
          primaryUnavailable=true;
          break primaryLookup;
        }
        if (!result.data?.scorecard?.tees.length) continue;
        const primary=result.data.scorecard;
        const latest=await client.auth.getSession();
        if(controller.signal.aborted)return;
        if(latest.error||latest.data.session?.user.id!==memberId){setStatus('missing');return;}
        setScorecard(primary);
        if(openGolfCourseId(course)){
          const publicCard=await readPublicCard();
          const reference=primary.tees[0]?.holes;
          if(controller.signal.aborted||!publicCard||!reference)return;
          const active=await client.auth.getSession();
          if(controller.signal.aborted||active.error||active.data.session?.user.id!==memberId)return;
          const added=publicCard.tees.filter(tee=>tee.holes.length===reference.length&&
            tee.holes.every((hole,index)=>hole.number===reference[index].number)&&
            !primary.tees.some(row=>teeKey(row.name)===teeKey(tee.name)&&row.group===tee.group))
            .map(tee=>({...tee,provider:'OpenGolfAPI' as const}));
          if(added.length)setScorecard(current=>current===primary?{...primary,tees:[...primary.tees,...added]}:current);
        }
        return;
      }
      if(controller.signal.aborted)return;
      const publicCard=await readPublicCard();
      if(controller.signal.aborted)return;
      if(publicCard){
        const latest=await client.auth.getSession();
        if(controller.signal.aborted)return;
        if(!latest.error&&latest.data.session?.user.id===memberId){setScorecard(publicCard);return;}
      }
      setStatus(primaryUnavailable?'unavailable':'missing');
    })().catch(() => { if (!controller.signal.aborted) setStatus('unavailable'); });
    return () => controller.abort();
  }, [course, memberId, city, region, countryCode, lookupAvailable, attempt, onPublicHoles]);

  const confirmedTee = selected && scorecard?.tees.includes(selected)
    ? selected
    : scorecard?.tees.find(card=>card.name+' · '+card.group===confirmedTeeName);
  const tee = confirmedTee ?? scorecard?.tees[0];
  const courseId = scorecardRoundCourseId(course);
  const teeProvider=tee?.provider??scorecard?.provider;
  const publishTee=useCallback((card:Tee,confirmed:boolean)=>{
    const provider=card.provider??scorecard?.provider;
    onCard?.({courseId,courseName:course.name,teeName:card.name+' · '+card.group,holes:card.holes,
      provider:provider==='OpenGolfAPI'?'OpenGolfAPI':undefined},scorecard?.location,confirmed,scorecard??undefined);
  },[onCard,courseId,course.name,scorecard]);
  useEffect(()=>{
    if(tee)publishTee(tee,!!confirmedTee);
  },[tee,confirmedTee,publishTee]);
  if (!scorecard || !tee) {
    if (lookupAvailable && status === undefined) return <TeeBoxesLoading key={attempt} showStart={!!onPlay}/>;
    if (alternateScorecard) return <>{alternateScorecard(false,()=>{setStatus(undefined);setAttempt(value=>value+1);})}</>;
    if (status === 'unavailable') return <Pressable accessibilityRole="button" onPress={() => {
      setStatus(undefined);
      setAttempt(value => value + 1);
    }}>
      <Text style={{...typography.caption,color:colors.muted}}>Scorecard service unavailable · Retry</Text>
    </Pressable>;
    return unavailable ? <Text style={{ ...typography.body, color: colors.muted }}>{unavailable}</Text> : null;
  }
  const teeLabel = (card: Tee) => [card.name,
    card.group === 'female' ? 'Women' : card.group === 'male' ? 'Men' : card.group].filter(Boolean).join(' · ');
  const details = [
    (tee.totalYards??tee.holes.reduce((total,hole)=>total+(hole.yards??0),0)).toLocaleString('en-US') + ' yd total',
    tee.courseRating != null ? 'Rating ' + tee.courseRating : null,
    tee.slopeRating != null ? 'Slope ' + tee.slopeRating : null,
  ].filter(Boolean).join(' · ');
  return <>
  <View style={roundSetupStyle}>
    <TeeBoxPicker selected={confirmedTee?teeLabel(confirmedTee)+' tees':undefined}
      expanded={showTees} onPress={()=>setShowTees(value=>!value)}/>
    {showTees && <View style={{gap:spacing.xs}}>
      {scorecard.tees.map((card,index)=>
        <Pressable key={index} accessibilityRole="button" accessibilityState={{selected:card===confirmedTee}}
          onPress={()=>{setSelected(card);publishTee(card,true);setShowTees(false);}}
          style={{minHeight:minimumTouch,justifyContent:'center',paddingHorizontal:spacing.sm,borderRadius:8,
            backgroundColor:card===confirmedTee?colors.forest:colors.mist}}>
          <Text style={{...typography.body,color:card===confirmedTee?colors.surface:colors.forest}}>{teeLabel(card)}</Text>
        </Pressable>)}
    </View>}
    {confirmedTee?.holes.every(hole=>hole.yards===undefined)&&<Text style={{...typography.caption,color:colors.muted}}>Hole yardages are unavailable.</Text>}
    {confirmedTee&&<Text style={{...typography.caption,color:colors.muted}}>{details} · {teeProvider}</Text>}
    {teeProvider==='OpenGolfAPI'&&<Text style={{...typography.caption,color:colors.muted}}>{openGolfAttribution}</Text>}
    {!confirmedTee&&<TeeBoxInstruction/>}
    {onPlay&&<RoundStartButton onPress={confirmedTee?()=>onPlay({
      courseId,courseName:course.name,teeName:confirmedTee.name+' · '+confirmedTee.group,holes:confirmedTee.holes,
      provider:teeProvider==='OpenGolfAPI'?'OpenGolfAPI':undefined,
    }):undefined}/>}
    {showHoleList && confirmedTee && tee.holes.map(hole => <Text key={hole.number} style={{ color: colors.ink }}>
      Hole {hole.number} · Par {hole.par}{hole.yards===undefined?'':` · ${hole.yards} yd`}
    </Text>)}
  </View>
  {alternateScorecard?.(true)}
  </>;
}
