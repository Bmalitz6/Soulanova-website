import {memberOpenGolf as openGolf} from '../memberOpenGolf';
import {productionGolfEnabled} from '../internalTestFlightPolicy';
import React, { useCallback, useEffect, useState } from 'react';
import { Linking, Pressable, Text, View } from 'react-native';
import { supabase, supabaseProjectUrl } from '../../supabase';
import { colors, minimumTouch, spacing, typography } from '../../design/tokens';
import {RoundStartButton,TeeBoxInstruction,TeeBoxPicker,TeeBoxesLoading,compactRoundControlsStyle,roundSetupStyle} from './TeeRoundControls';
import {scorecardQueries} from './scorecardQueries';
import {openGolfAttribution} from '../canonical/src/data/openGolf';
import {teeKey} from '../canonical/src/data/courseFacts';
import {openGolfCourseId} from './openGolfHoleDiagrams';
import {scorecardRoundCourseId} from './reviewedRoundAerials';
import {reviewedClubScorecard,clubScorecardAttribution} from './reviewedClubScorecards';
import type { ScorecardIdentity } from './reviewedHoleThumbnails';
import type { LocalCourseCard } from '../fieldRound';
import type { Coordinate,Hole } from '../canonical/src/domain/types';
import type { DiscoveryCourse } from '../canonical/src/domain/teeTimes/types';
import type {AppScorecard} from './golfCoreScorecard';
import {isAustriaBetaCourse} from '../memberCourses/austriaBeta';
import {GolfCoreSourceLink} from '../GolfCoreSourceLink';

type Tee = {
  group: string;
  provider?:LocalCourseCard['provider'];
  name: string;
  courseRating: number | null;
  slopeRating: number | null;
  totalYards?:number;
  holes: { number: number; par: number; yards?: number; handicap?: number | null }[];
};
type Scorecard = ScorecardIdentity & { tees: Tee[]; location?: Coordinate;attribution?:string;sourceURL?:string;mapTees?:readonly {holes:LocalCourseCard['holes']}[] };
export type ScorecardSelection = (card: LocalCourseCard, location?: Coordinate, confirmed?:boolean, identity?:Scorecard) => void;

export function FallbackScorecard({ course, memberId, unavailable, onPlay, onCard, onPublicHoles, confirmedTeeName, showHoleList = true, alternateScorecard, nationalScorecard, nationalPending, compact = false }: { course: DiscoveryCourse; memberId?: string; unavailable: string; confirmedTeeName?: string; showHoleList?: boolean; alternateScorecard?: (imageryOnly: boolean, retryScorecard?:()=>void) => React.ReactNode; onCard?: ScorecardSelection; onPublicHoles?:(holes:readonly Hole[])=>void; onPlay?: (card:LocalCourseCard) => void; nationalScorecard?:AppScorecard|null; nationalPending?:boolean; compact?:boolean }) {
  const [providerScorecard, setScorecard] = useState<Scorecard | null>(null);
  const scorecard:Scorecard|null=nationalScorecard??providerScorecard;
  const [selected, setSelected] = useState<Tee>();
  const [showTees, setShowTees] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<'unavailable'|'missing'>();
  // Directory results may carry only a country hint. The server verifies the
  // returned club, layout and locality before using its scorecard.
  const queries = React.useMemo(() => scorecardQueries(course), [course]);
  const lookupAvailable = !isAustriaBetaCourse(course)&&!nationalPending&&!nationalScorecard&&!!((productionGolfEnabled || supabaseProjectUrl === 'https://rhkaerduobytsmezllpe.supabase.co') &&
    supabase && memberId && queries.length);
  useEffect(() => {
    if (!lookupAvailable || !supabase) return;
    const controller = new AbortController();
    const client = supabase;
    const readPublicCard=async()=>{
      const directoryCourse=course.course??(course.source==='course-api'
        ?await openGolf.detailForSavedCourse(course,controller.signal).catch(()=>null):null);
      if(!directoryCourse||controller.signal.aborted)return null;
      const scorecard=await openGolf.playableScorecard(directoryCourse,controller.signal,holes=>{
        if(!controller.signal.aborted)onPublicHoles?.(holes);
      }).catch(()=>null);
      return controller.signal.aborted?null:scorecard??reviewedClubScorecard(directoryCourse);
    };
    void (async () => {
      const session = await client.auth.getSession();
      if (controller.signal.aborted) return;
      if (session.error || session.data.session?.user.id !== memberId) {setStatus('missing');return;}
      let primaryUnavailable=false;
      for (const body of queries) {
        if (controller.signal.aborted || session.data.session?.user.id !== memberId) return;
        const result = await client.functions.invoke<{ scorecard: Scorecard | null }>('soulgolf-scorecard', {
          body,
          signal: controller.signal, timeout: 12_000,
        });
        if (controller.signal.aborted) return;
        if (result.error) {
          if(result.error.context?.status===401||result.error.context?.status===403){
            setStatus('unavailable');
            return;
          }
          primaryUnavailable=true;
          break;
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
          if(controller.signal.aborted||publicCard?.provider!=='OpenGolfAPI'||!reference)return;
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
  }, [course, memberId, queries, lookupAvailable, attempt, onPublicHoles]);

  const confirmedTee = selected && scorecard?.tees.includes(selected)
    ? selected
    : scorecard?.tees.find(card=>card.name+' · '+card.group===confirmedTeeName);
  const tee = confirmedTee ?? scorecard?.tees[0];
  const courseId = scorecardRoundCourseId(course);
  const teeProvider=tee?.provider??scorecard?.provider;
  const publishTee=useCallback((card:Tee,confirmed:boolean)=>{
    const provider=card.provider??scorecard?.provider;
    onCard?.({courseId,courseName:course.name,teeName:card.name+' · '+card.group,holes:card.holes,
      provider:provider==='OpenGolfAPI'||provider==='ClubScorecard'||provider==='GolfCore'?provider:undefined,
      ...(provider==='GolfCore'?{golfCoreSourceURL:scorecard?.sourceURL}:{})},scorecard?.location,confirmed,scorecard??undefined);
  },[onCard,courseId,course.name,scorecard]);
  useEffect(()=>{
    if(tee)publishTee(tee,!!confirmedTee);
  },[tee,confirmedTee,publishTee]);
  if (!scorecard || !tee) {
    if (nationalPending || lookupAvailable && status === undefined) return <TeeBoxesLoading key={attempt} showStart={!!onPlay} compact={compact}/>;
    if (alternateScorecard) return <>{alternateScorecard(false,()=>{setStatus(undefined);setAttempt(value=>value+1);})}</>;
    if (status === 'unavailable') return <Pressable accessibilityRole="button" onPress={() => {
      setStatus(undefined);
      setAttempt(value => value + 1);
    }}>
      <Text style={{...typography.caption,color:colors.muted}}>Scorecard service unavailable · Retry</Text>
    </Pressable>;
    const notice = isAustriaBetaCourse(course) ? 'Scorecard unavailable. You can enter scores manually.' : unavailable;
    return notice ? <Text style={{ ...typography.body, color: colors.muted }}>{notice}</Text> : null;
  }
  const teeLabel = (card: Tee) => [card.name,
    card.group === 'female' ? 'Women' : card.group === 'male' ? 'Men' : card.group].filter(Boolean).join(' · ');
  const details = [
    (tee.totalYards??tee.holes.reduce((total,hole)=>total+(hole.yards??0),0)).toLocaleString('en-US') + ' yd total',
    tee.courseRating != null ? 'Rating ' + tee.courseRating : null,
    tee.slopeRating != null ? 'Slope ' + tee.slopeRating : null,
  ].filter(Boolean).join(' · ');
  const teeChoices=scorecard.tees.map((card,index)=>
    <Pressable key={index} accessibilityRole="button" accessibilityState={{selected:card===confirmedTee}}
      onPress={()=>{setSelected(card);publishTee(card,true);setShowTees(false);}}
      style={{minHeight:minimumTouch,justifyContent:'center',paddingHorizontal:spacing.sm,borderRadius:8,
        backgroundColor:card===confirmedTee?colors.forest:colors.mist}}>
      <Text style={{...typography.body,color:card===confirmedTee?colors.surface:colors.forest}}>{teeLabel(card)}</Text>
    </Pressable>);
  const start=onPlay&&<RoundStartButton compact={compact} label={compact?'Start round':'Start Round'} accessibilityLabel="Start Round"
    onPress={confirmedTee?()=>onPlay({
      courseId,courseName:course.name,teeName:confirmedTee.name+' · '+confirmedTee.group,holes:confirmedTee.holes,
      provider:teeProvider==='OpenGolfAPI'||teeProvider==='ClubScorecard'||teeProvider==='GolfCore'?teeProvider:undefined,
      ...(teeProvider==='GolfCore'?{golfCoreSourceURL:scorecard.sourceURL}:{}),
    }):undefined}/>;
  return <>
  <View style={compact?{gap:4}:roundSetupStyle}>
    <View style={compact?compactRoundControlsStyle:undefined}>
      <View style={compact?{flex:1,minWidth:0}:undefined}>
        <TeeBoxPicker selected={confirmedTee?teeLabel(confirmedTee)+(compact?'':' tees'):undefined}
          expanded={showTees} onPress={()=>setShowTees(value=>!value)}>
          {compact?<>{teeChoices}{confirmedTee&&<Text style={typography.caption}>{details}</Text>}</>:null}
        </TeeBoxPicker>
      </View>
      {compact&&start}
    </View>
    {!compact&&showTees&&<View style={{gap:spacing.xs}}>{teeChoices}</View>}
    {!compact&&confirmedTee?.holes.every(hole=>hole.yards===undefined)&&<Text style={{...typography.caption,color:colors.muted}}>Hole yardages are unavailable.</Text>}
    {!compact&&confirmedTee&&<Text style={{...typography.caption,color:colors.muted}}>{details} · {teeProvider==='ClubScorecard'?clubScorecardAttribution:teeProvider}</Text>}
    {teeProvider==='OpenGolfAPI'&&<Text style={{...typography.caption,fontSize:compact?10:typography.caption.fontSize,color:colors.muted}}>{openGolfAttribution}</Text>}
    {compact&&teeProvider&&teeProvider!=='OpenGolfAPI'&&teeProvider!=='ClubScorecard'&&teeProvider!=='GolfCore'&&
      <Text style={{fontSize:10,color:colors.muted}}>{scorecard.attribution??teeProvider}</Text>}
    {teeProvider==='GolfCore'&&<GolfCoreSourceLink sourceURL={scorecard.sourceURL}/>}
    {teeProvider==='ClubScorecard'&&scorecard.sourceURL&&<Pressable accessibilityRole="link"
     onPress={()=>{void Linking.openURL(scorecard.sourceURL!).catch(()=>{});}}>
      <Text style={{...typography.caption,fontSize:compact?10:typography.caption.fontSize,color:colors.forest}}>{scorecard.attribution??clubScorecardAttribution}</Text>
    </Pressable>}
    {!compact&&!confirmedTee&&<TeeBoxInstruction/>}
    {!compact&&start}
    {showHoleList && confirmedTee && tee.holes.map(hole => <Text key={hole.number} style={{ color: colors.ink }}>
      Hole {hole.number} · Par {hole.par}{hole.yards===undefined?'':` · ${hole.yards} yd`}
    </Text>)}
  </View>
  {alternateScorecard?.(true)}
  </>;
}
