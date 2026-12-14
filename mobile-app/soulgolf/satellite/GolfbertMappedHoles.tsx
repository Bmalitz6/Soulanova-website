import React, {useCallback, useEffect, useRef, useState} from 'react';
import {ActivityIndicator, FlatList, Modal, Pressable, SafeAreaView, Text, View} from 'react-native';
import {colors, minimumTouch, radii, spacing, typography} from '../../design/tokens';
import {localHoleStrokeIndex, type LocalCourseCard} from '../fieldRound';
import {editorialFont} from '../canonical/src/components/ui';
import {RefinedFlag} from '../canonical/src/components/GolfGraphics';
import {readGolfbertMappedHoles, readGolfbertPreviewBatch, readGolfbertPreviewHole, readGolfbertTeeCards} from './golfbertPreview';
import {orientedHoleViewport} from './holeViewport';
import {ScorecardHoleAerial} from './ScorecardHoleAerial';
import {PremiumHoleThumbnailArtwork} from './PremiumCourseThumbnail';
import {golfPremium as premium} from './premiumTheme';

type Preview = Awaited<ReturnType<typeof readGolfbertPreviewHole>>;
const previewWidth = 62;
const previewHeight = 80;
function Thumbnail({data, hole}: {data?: Preview | null; hole: number}) {
  const viewport = data?.polygons.length ? orientedHoleViewport([data.tee, data.green], previewWidth, previewHeight,
    'vertical', {top: 8, right: 7, bottom: 8, left: 7},
    data.polygons.flatMap(polygon => polygon.points)) : null;
  if (data && viewport) {
    const shapes = data.polygons.map(polygon => ({
      key: polygon.key,
      kind: polygon.key.startsWith('Green') ? 'green' : polygon.key.startsWith('Sand') ? 'bunker' : 'fairway',
      d: polygon.points.map((point, index) => {
        const {x, y} = viewport.project(point);
        return (index ? 'L' : 'M') + x.toFixed(2) + ',' + y.toFixed(2);
      }).join(' ') + ' Z',
    }));
    return <PremiumHoleThumbnailArtwork width={previewWidth} height={previewHeight} shapes={shapes}
      accessibilityLabel={`Hole ${hole} map thumbnail · Golfbert`}/>;
  }
  return <View style={{width: previewWidth, height: previewHeight, borderRadius: 11,
    borderWidth: 1.5, borderColor: premium.goldBorder, backgroundColor: premium.ivory,
    alignItems: 'center', justifyContent: 'center'}}>
    {data === undefined
      ? <ActivityIndicator color={premium.forest} accessibilityLabel={`Loading Hole ${hole} preview`}/>
      : <View accessibilityLabel={`Hole ${hole} preview unavailable`}><RefinedFlag color={premium.goldText}/></View>}
  </View>;
}

export function GolfbertMappedHoles({layout, teeCard, knownCards, sessionCurrent, onClose}: {
  layout: {id: number; label: string; teeOffset?: number; teeName?: string};
  teeCard?: LocalCourseCard;
  knownCards?: readonly LocalCourseCard[] | null;
  sessionCurrent: () => boolean;
  onClose: () => void;
}) {
  const [holes, setHoles] = useState<number[]>();
  const [indexFailed, setIndexFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [visibleHoles, setVisibleHoles] = useState<number[]>([]);
  const [selectedHole, setSelectedHole] = useState<number>();
  const [previews, setPreviews] = useState<Record<number, Preview | null>>({});
  const inFlight = useRef<AbortController | null>(null);
  const [standaloneCards, setStandaloneCards] = useState<LocalCourseCard[]>();
  const [standaloneTee, setStandaloneTee] = useState<string>();
  const [batchEnabled, setBatchEnabled] = useState(false);
  const cards = knownCards ?? standaloneCards;
  const needsStandalone = !teeCard;
  const card = teeCard ?? cards?.find(option => option.teeName === (standaloneTee ?? layout.teeName)) ?? cards?.[0];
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
      setVisibleHoles(numbers.slice(0, 3));
    }).catch(() => {
      if (!controller.signal.aborted && sessionCurrent()) setIndexFailed(true);
    });
    return () => controller.abort();
  }, [layout.id, attempt, sessionCurrent]);

  useEffect(() => {
    if (!holes?.length || !needsStandalone || cards || knownCards === null || !sessionCurrent()) return;
    const controller = new AbortController();
    void readGolfbertTeeCards(layout.id, controller.signal).then(cards => cards.filter(option =>
      [9, 18].includes(option.holes.length) && option.holes.every((hole, i) => hole.number === i + 1)
    )).catch(() => []).then(cards => {
      if (!controller.signal.aborted && sessionCurrent()) setStandaloneCards(cards);
    });
    return () => controller.abort();
  }, [holes, layout.id, needsStandalone, sessionCurrent, cards, knownCards]);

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
    const load = batchEnabled && selectedHole === undefined && pending.length > 1 && Object.keys(previews).length
      ? readGolfbertPreviewBatch(layout.id, pending.slice(0, 3), layout.label, controller.signal)
      : readGolfbertPreviewHole(courseId, nextHole, undefined, layout.label, controller.signal)
        .then(data => ({[nextHole]: data}));
    void load.catch(() => ({[nextHole]: null})).then(data => {
      if (inFlight.current !== controller) return;
      inFlight.current = null;
      if (!controller.signal.aborted && sessionCurrent()) {
        setPreviews(current => ({...current, ...data}));
      }
    });
  }, [batchEnabled, courseId, layout.id, layout.label, nextHole, previews, selectedHole, sessionCurrent, visibleHoles]);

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
  const holeFacts = (hole: number) => {
    // The tee offset applies only to an exact 18-hole card in round order.
    const row = card && (!teeCard || hole <= 9) && card.holes[hole - 1 + (teeCard ? layout.teeOffset ?? 0 : 0)];
    if (!row) {
      const par = standaloneCards?.[0]?.holes[hole - 1]?.par;
      return par && standaloneCards?.every(option => option.holes[hole - 1]?.par === par)
        ? `Par ${par}` : 'Mapped hole';
    }
    const handicap = localHoleStrokeIndex(row);
    return `Par ${row.par} · ${row.yards} yd${handicap ? ` · Hcp ${handicap}` : ''}`;
  };
  const back = selectedHole === undefined ? onClose : () => setSelectedHole(undefined);
  return <Modal visible onRequestClose={back}>
    <SafeAreaView style={{flex: 1, backgroundColor: premium.ivory}}>
      <Pressable accessibilityRole="button" onPress={back}
        style={{minHeight: minimumTouch, justifyContent: 'center', paddingHorizontal: spacing.md}}>
        <Text style={{...typography.action, color: colors.forest}}>
          {selectedHole === undefined ? 'Back to Course' : 'Back to mapped holes'}
        </Text>
      </Pressable>
      <View style={{flex: 1, display: selectedHole === undefined ? 'flex' : 'none'}}>
        <FlatList data={holes ?? []} keyExtractor={String} initialNumToRender={8}
          windowSize={3} onViewableItemsChanged={onViewableItemsChanged}
          contentContainerStyle={{padding: spacing.md, gap: spacing.sm}}
          ListHeaderComponent={<View style={{gap: spacing.sm}}>
            <Text accessibilityRole="header" style={{...typography.section, color: premium.forest}}>{layout.label}</Text>
            {needsStandalone && !!holes?.length && <>
              <Text style={{...typography.caption, color: colors.muted}}>{cards
                ? cards.length ? 'Tee card · Golfbert' : 'Tee card unavailable'
                : 'Loading tee card…'}</Text>
              <View style={{flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs}}>
                {cards?.map(option => <Pressable key={option.teeName} accessibilityRole="button"
                  accessibilityLabel={option.teeName + ' tee'} accessibilityState={{selected: card === option}}
                  onPress={() => setStandaloneTee(option.teeName)}
                  style={{minHeight: minimumTouch, justifyContent: 'center', paddingHorizontal: spacing.sm,
                    borderRadius: radii.control, backgroundColor: card === option ? premium.forest : colors.mist}}>
                  <Text style={{...typography.action, color: card === option ? premium.surface : premium.forest}}>{option.teeName}</Text>
                </Pressable>)}
              </View>
            </>}
            {teeCard && <Text style={typography.caption}>{teeCard.teeName} tee</Text>}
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
            <Thumbnail data={previews[item]} hole={item}/>
            <Text style={{width: 10, fontSize: 24, color: premium.gold}}>›</Text>
          </Pressable>}/>
      </View>
      {selectedHole !== undefined && <>
        <ScorecardHoleAerial courseId={courseId} hole={selectedHole}
        par={null} yards={0} teeName="" courseName={layout.label} fitAvailableHeight mapOnly
        scorecardCaption={card ? card.teeName + ' tee · ' + holeFacts(selectedHole) : undefined}
        paidPreview={selectedHole in previews ? {data: previews[selectedHole] ?? undefined} : undefined}/>
      </>}
    </SafeAreaView>
  </Modal>;
}
