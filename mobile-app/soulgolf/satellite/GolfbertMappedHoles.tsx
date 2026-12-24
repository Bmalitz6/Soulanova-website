import type {FlyoverVisits} from './holeFlyover';
import {RoundStartButton,TeeBoxInstruction,TeeBoxesLoading} from './TeeRoundControls';
import React, {useCallback, useEffect, useRef, useState} from 'react';
import {FlatList, Modal, Pressable, SafeAreaView, Text, View,useWindowDimensions} from 'react-native';
import {colors, minimumTouch, radii, spacing, typography} from '../../design/tokens';
import {localHoleStrokeIndex, type LocalCourseCard} from '../fieldRound';
import {editorialFont} from '../canonical/src/components/ui';
import {readGolfbertMappedHoles, readGolfbertPreviewBatch, readGolfbertPreviewHole, readGolfbertTeeCards} from './golfbertPreview';
import {ScorecardHoleAerial} from './ScorecardHoleAerial';
import {golfPremium as premium} from './premiumTheme';
import {GolfbertHoleThumbnail,type MappedHolePreview} from './GolfbertHoleThumbnail';
import {CourseCardIllustration} from '../memberCourses/CourseCardIllustration';
import {holeThumbnailSize} from './holeViewport';
import type {OwnerExportLayout} from './ownerExportLayout';

import {shotHistoryAvailable} from '../shotHistory';
import {quickRoundScoringEnabled} from '../QuickRoundScoring';

export type MappedHoleScoreRequest = { card?: LocalCourseCard; courseName: string; hole?: number; holeCount: 9 | 18; mapCourseId?: string; action?: 'score'|'shot'; teeConfirmed?: boolean };

type Preview = MappedHolePreview;
export function GolfbertMappedHoles({layout, teeCard, teeConfirmed, knownCards, previewCache, renderScoring, sessionCurrent, onClose, routeLayout, routeCourseId, flyoverVisits}: {
  layout: {id: number; label: string; teeOffset?: number; teeName?: string};
  teeCard?: LocalCourseCard;
  teeConfirmed?:boolean;
  knownCards?: readonly LocalCourseCard[] | null;
  previewCache: Map<number, Preview>;
  routeLayout?: OwnerExportLayout;
  routeCourseId?: string;
  flyoverVisits?: FlyoverVisits;
  renderScoring?: (request: MappedHoleScoreRequest, onExit: () => void, onSavedHoleAdvance?: (hole: number) => void) => React.ReactNode;
  sessionCurrent: () => boolean;
  onClose: () => void;
}) {
  const thumbnail=holeThumbnailSize(useWindowDimensions().width);
  const [holes, setHoles] = useState<number[]>();
  const [indexFailed, setIndexFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [visibleHoles, setVisibleHoles] = useState<number[]>([]);
  const [selectedHole, setSelectedHole] = useState<number>();
  const [previews, setPreviews] = useState<Record<number, Preview | null>>(() => Object.fromEntries(previewCache));
  const [loadingHoles, setLoadingHoles] = useState<number[]>([]);
  const [scoring, setScoring] = useState<MappedHoleScoreRequest>();
  const inFlight = useRef<AbortController | null>(null);
  const [standaloneCards, setStandaloneCards] = useState<LocalCourseCard[]>();
  const [standaloneTee, setStandaloneTee] = useState<string>();
  const [batchEnabled, setBatchEnabled] = useState(false);
  const cards = knownCards ?? standaloneCards;
  const needsStandalone = !teeCard;
  const cardPending = needsStandalone && !cards;
  const card = teeCard ?? cards?.find(option => option.teeName === (standaloneTee ?? layout.teeName)) ?? cards?.[0];
  const roundTeeConfirmed = teeCard ? teeConfirmed===true : cards?.some(option=>option.teeName===standaloneTee)===true;
  const courseId = 'golfbert-preview-' + layout.id;
  const onViewableItemsChanged = useCallback(({viewableItems}: {viewableItems: {item: number}[]}) => {
    const next = viewableItems.map(item => item.item);
    setVisibleHoles(current => current.join(',') === next.join(',') ? current : next);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    readGolfbertMappedHoles(layout.id, controller.signal).then(({holes: numbers, supportsMapBatch}) => {
      if (controller.signal.aborted || !sessionCurrent()) return;
      setHoles(numbers);
      setBatchEnabled(supportsMapBatch);
      setVisibleHoles(current => current.length ? current : numbers.slice(0, 3));
    }).catch(() => {
      if (!controller.signal.aborted && sessionCurrent()) {
        setIndexFailed(true);
        setVisibleHoles(current => current.length ? current : [1, 2, 3]);
      }
    });
    return () => controller.abort();
  }, [layout.id, attempt, sessionCurrent]);

  useEffect(() => {
    if (!needsStandalone || cards || knownCards === null || !sessionCurrent()) return;
    const controller = new AbortController();
    void readGolfbertTeeCards(layout.id, controller.signal).then(cards => cards.filter(option =>
      [9, 18].includes(option.holes.length) && option.holes.every((hole, i) => hole.number === i + 1)
    )).catch(() => []).then(cards => {
      if (!controller.signal.aborted && sessionCurrent()) setStandaloneCards(cards);
    });
    return () => controller.abort();
  }, [layout.id, needsStandalone, sessionCurrent, cards, knownCards]);

  useEffect(() => () => {
    inFlight.current?.abort();
    inFlight.current = null;
  }, [courseId, sessionCurrent]);

  const nextHole = selectedHole ?? visibleHoles.find(number => !(number in previews));
  useEffect(() => {
    if (nextHole === undefined || nextHole in previews || inFlight.current || !sessionCurrent()) return;
    const controller = new AbortController();
    inFlight.current = controller;
    const pending = visibleHoles.filter(number => !(number in previews));
    const batch = batchEnabled && selectedHole === undefined && pending.length > 1;
    const requested = batch ? pending.slice(0, 3) : [nextHole];
    setLoadingHoles(requested);
    const load = batch
      ? readGolfbertPreviewBatch(layout.id, requested, layout.label, controller.signal)
      : readGolfbertPreviewHole(courseId, nextHole, undefined, layout.label, controller.signal)
        .then(data => ({[nextHole]: data}));
    void load.catch(() => ({[nextHole]: null})).then(data => {
      if (inFlight.current !== controller) return;
      inFlight.current = null;
      if (!controller.signal.aborted && sessionCurrent()) {
        for (const [number, preview] of Object.entries(data)) {
          if (preview) previewCache.set(Number(number), preview);
        }
        setLoadingHoles([]);
        setPreviews(current => ({...current, ...data}));
      }
    });
  }, [batchEnabled, courseId, layout.id, layout.label, nextHole, previewCache, previews, selectedHole, sessionCurrent, visibleHoles]);

  const openHole = (number: number) => {
    if (previews[number] === null) {
      setPreviews(current => {
        const next = {...current};
        delete next[number];
        return next;
      });
    }
    setSelectedHole(number);
  };
  const rowForHole = (hole: number) => card && (!teeCard || hole <= 9)
    ? card.holes[hole - 1 + (teeCard ? layout.teeOffset ?? 0 : 0)] : undefined;
  const holeFacts = (hole: number) => {
    const row = rowForHole(hole);
    if (!row) return cardPending?'Loading tee card…':'Tee data unavailable';
    const handicap = localHoleStrokeIndex(row);
    return `Par ${row.par}${row.yards===undefined?'':` · ${row.yards} yd`}${handicap ? ` · Hcp ${handicap}` : ''}`;
  };
  const cardHoles = card?.holes
    .slice(teeCard ? layout.teeOffset ?? 0 : 0, teeCard ? (layout.teeOffset ?? 0) + 9 : undefined)
    .map(row => row.number - (teeCard ? layout.teeOffset ?? 0 : 0));
  const displayedHoles = [...new Set([...(holes ?? []), ...(cardHoles ?? [])])].sort((a, b) => a - b);
  const selectedRow = selectedHole===undefined?undefined:rowForHole(selectedHole);
  const selectedIndex = selectedHole===undefined ? -1 : displayedHoles.indexOf(selectedHole);
  const previousHole = displayedHoles[selectedIndex-1];
  const followingHole = selectedIndex<0 ? undefined : displayedHoles[selectedIndex+1];
  const openScoring = (hole: number, action:'score'|'shot'='score') => {
    const row = rowForHole(hole);
    setScoring({card:row?card:undefined,courseName:layout.label,hole:row?.number??hole,
      holeCount:card?.holes.length===18||(!teeCard&&displayedHoles?.some(number=>number>9))?18:9,
      action,teeConfirmed:roundTeeConfirmed});
  };
  const startRound = () => {
    if(card&&!roundTeeConfirmed)return;
    const offset = teeCard ? layout.teeOffset ?? 0 : 0;
    const nineCard = teeCard ? {
      ...teeCard, courseId: courseId + '-nine', courseName: layout.label,
      holes: teeCard.holes.slice(offset,offset+9).map((row,index)=>({...row,number:index+1})),
    } : card;
    setScoring({card:nineCard,courseName:layout.label,
      holeCount:nineCard?.holes.length===18||!nineCard&&displayedHoles.some(number=>number>9)?18:9,
      mapCourseId:courseId});
  };
  const back = scoring ? () => setScoring(undefined) : selectedHole === undefined ? onClose : () => setSelectedHole(undefined);
  const scoreOwnsHeader=!!renderScoring&&scoring?.action==='score'&&quickRoundScoringEnabled();
  return <Modal visible onRequestClose={back}>
    <SafeAreaView style={{flex: 1, backgroundColor: premium.ivory}}>
      {!scoreOwnsHeader&&<Pressable accessibilityRole="button" onPress={back}
        style={{minHeight: minimumTouch, justifyContent: 'center', paddingHorizontal: spacing.md}}>
        <Text style={{...typography.action, color: colors.forest}}>
          {scoring ? selectedHole===undefined?'Back to mapped holes':'Back to hole map' : selectedHole === undefined ? 'Back to Course' : 'Back to mapped holes'}
        </Text>
      </Pressable>}
      <View style={{flex: 1, display: selectedHole === undefined && !scoring ? 'flex' : 'none'}}>
        <FlatList data={displayedHoles ?? []} keyExtractor={String} initialNumToRender={8}
          windowSize={3} onViewableItemsChanged={onViewableItemsChanged}
          contentContainerStyle={{padding: spacing.md, gap: spacing.sm}}
          ListHeaderComponent={<View style={{gap: spacing.sm}}>
            <Text accessibilityRole="header" style={{...typography.section, color: premium.forest}}>{layout.label}</Text>
            {needsStandalone && !!displayedHoles?.length && <>
              {cardPending?<TeeBoxesLoading showStart={!!renderScoring}/>:<Text style={{...typography.caption,color:colors.muted}}>
                {cards?.length?'Tee card · Golfbert':'Tee card unavailable'}
              </Text>}
              <View style={{flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs}}>
                {cards?.map(option => <Pressable key={option.teeName} accessibilityRole="button"
                  accessibilityLabel={option.teeName + ' tee'} accessibilityState={{selected: roundTeeConfirmed && card === option}}
                  onPress={() => setStandaloneTee(option.teeName)}
                  style={{minHeight: minimumTouch, justifyContent: 'center', paddingHorizontal: spacing.sm,
                    borderRadius: radii.control, backgroundColor: roundTeeConfirmed && card === option ? premium.forest : colors.mist}}>
                  <Text style={{...typography.action, color: roundTeeConfirmed && card === option ? premium.surface : premium.forest}}>{option.teeName}</Text>
                </Pressable>)}
              </View>
            </>}
            {teeCard && <Text style={typography.caption}>{teeCard.teeName} tee</Text>}
            {renderScoring && (card || (!cardPending && displayedHoles.length>0)) && <>
              {card&&!roundTeeConfirmed&&<TeeBoxInstruction/>}
              <RoundStartButton label={card?'Start Round':'Manual Scoring'}
                onPress={!card||roundTeeConfirmed?startRound:undefined}/>
            </>}
          </View>}
          ListEmptyComponent={indexFailed
            ? <Pressable accessibilityRole="button" onPress={() => { setIndexFailed(false); setAttempt(value => value + 1); }}>
              <Text style={typography.action}>Could not load mapped holes · Retry</Text>
            </Pressable>
            : <Text accessibilityLiveRegion="polite" style={typography.body}>
              {holes ? 'No mapped holes available for this layout.' : 'Loading mapped holes…'}
            </Text>}
          ListFooterComponent={holes?.length ? <Text style={typography.caption}>Hole maps · Golfbert</Text> : undefined}
          renderItem={({item}) => <Pressable accessibilityRole="button" accessibilityLabel={'Open Hole ' + item}
            onPress={() => openHole(item)}
            style={{minHeight: 82, padding: spacing.sm, flexDirection: 'row', alignItems: 'center',
              gap: spacing.sm, borderRadius: radii.card, backgroundColor: premium.surface,
              borderWidth: 1, borderColor: premium.line, boxShadow: premium.shadow}}>
            <View style={{width: 36, height: 36, borderRadius: 18, backgroundColor: premium.forest,
              borderWidth: 2, borderColor: premium.gold, alignItems: 'center', justifyContent: 'center'}}>
              <Text maxFontSizeMultiplier={1.3} adjustsFontSizeToFit numberOfLines={1}
                style={{fontFamily: editorialFont, fontSize: 23, color: premium.surface}}>{item}</Text>
            </View>
            <View style={{flex: 1, minWidth: 0, gap: spacing.xs}}>
              <Text style={{fontFamily: editorialFont, fontSize: 17, fontWeight: '700', color: premium.forest}}>Hole {item}</Text>
              <Text style={{...typography.caption, color: colors.ink}}>{holeFacts(item)}</Text>
            </View>
            <View testID="hole-thumbnail-frame" pointerEvents="none" style={{...thumbnail,borderRadius:10,borderWidth:1.2,
              borderColor:premium.gold,overflow:'hidden',backgroundColor:colors.mist,justifyContent:'center',alignItems:'center'}}>
              <GolfbertHoleThumbnail data={previews[item]} hole={item} publishedYards={rowForHole(item)?.yards}
                loading={loadingHoles.includes(item)} {...thumbnail} fallback={<CourseCardIllustration courseKey={courseId}
                  courseName={layout.label} holeNumber={item} width={thumbnail.width-3} height={thumbnail.height-3}/>}/>
            </View>
            <Text style={{width: 10, fontSize: 24, color: premium.gold}}>›</Text>
          </Pressable>}/>
      </View>
      {scoring&&renderScoring ? renderScoring(scoring,back,scoring.hole===undefined ? undefined : nextRoundHole=>{
        if(!sessionCurrent())return;
        const nextMappedHole=nextRoundHole-(scoring.card&&teeCard ? layout.teeOffset??0 : 0);
        if(displayedHoles.includes(nextMappedHole))openHole(nextMappedHole);
        else setSelectedHole(undefined);
        setScoring(undefined);
      }) : selectedHole !== undefined &&
        <ScorecardHoleAerial courseId={courseId} hole={selectedHole}
          par={selectedRow?.par??null} yards={selectedRow?.yards??0} teeName={card?.teeName??''}
          courseName={layout.label} fitAvailableHeight mapOnly
          flyoverKey={JSON.stringify([courseId,selectedHole])} flyoverVisits={flyoverVisits}
          flyoverLayout={layout.teeOffset===undefined&&previews[selectedHole]?routeLayout:undefined}
          flyoverPublicCourseId={layout.teeOffset===undefined&&previews[selectedHole]?routeCourseId:undefined}
          holeActions={[
            {label:'Previous hole', glyph:'‹', disabled:previousHole===undefined, onPress:()=>{if(previousHole!==undefined)openHole(previousHole);}},
            ...(renderScoring && !cardPending ? [{
              label:selectedRow?'Score Hole '+selectedRow.number:'Score manually', glyph:'Score',
              onPress:()=>openScoring(selectedHole),
            }] : []),
            ...(renderScoring&&!cardPending&&shotHistoryAvailable?[{
              label:'Track shot',glyph:'Shot',onPress:()=>openScoring(selectedHole,'shot'),
            }]:[]),
            {label:'Next hole', glyph:'›', disabled:followingHole===undefined, onPress:()=>{if(followingHole!==undefined)openHole(followingHole);}},
          ]}
          scorecardCaption={selectedRow?card?.teeName+' tee · '+holeFacts(selectedHole):cardPending?'Loading tee card…':'Par and tee yardage unavailable'}
          paidPreview={selectedHole in previews ? {data: previews[selectedHole] ?? undefined} : undefined}
          onRetryImagery={()=>openHole(selectedHole)}/>}
    </SafeAreaView>
  </Modal>;
}
