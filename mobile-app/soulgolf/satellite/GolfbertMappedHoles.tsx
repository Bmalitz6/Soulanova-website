import React, {useCallback, useEffect, useRef, useState} from 'react';
import {FlatList, Modal, Pressable, SafeAreaView, Text, View} from 'react-native';
import Svg, {Circle, Polygon, Polyline} from 'react-native-svg';
import {colors, minimumTouch, radii, spacing, typography} from '../../design/tokens';
import {localHoleStrokeIndex, type LocalCourseCard} from '../fieldRound';
import {editorialFont} from '../canonical/src/components/ui';
import {readGolfbertMappedHoles, readGolfbertPreviewHole} from './golfbertPreview';
import {orientedHoleViewport} from './holeViewport';
import {ScorecardHoleAerial} from './ScorecardHoleAerial';

type Preview = Awaited<ReturnType<typeof readGolfbertPreviewHole>>;
const previewWidth = 62;
const previewHeight = 80;
const maxVisiblePreviews = 4;

function Thumbnail({data}: {data?: Preview | null}) {
  const viewport = data && orientedHoleViewport([data.tee, data.green], previewWidth, previewHeight,
    'vertical', {top: 6, right: 6, bottom: 6, left: 6},
    data.polygons.flatMap(polygon => polygon.points));
  if (!data || !viewport) return null;
  const points = (path: typeof data.polygons[number]['points']) => path.map(point => {
    const {x, y} = viewport.project(point);
    return `${x},${y}`;
  }).join(' ');
  const green = viewport.project(data.green);
  return <Svg width={previewWidth} height={previewHeight}>
    {data.polygons.map(polygon => <Polygon key={polygon.key} points={points(polygon.points)}
      fill={polygon.fill} stroke={colors.forest} strokeWidth={0.45}/>)}
    <Polyline points={points([data.tee, data.green])} fill="none" stroke={colors.forest}
      strokeOpacity={0.5} strokeWidth={0.7} strokeDasharray="2 2"/>
    <Circle cx={green.x} cy={green.y} r={2} fill={colors.forest}/>
  </Svg>;
}

export function GolfbertMappedHoles({layout, teeCard, sessionCurrent, onClose}: {
  layout: {id: number; label: string; teeOffset?: number};
  teeCard?: LocalCourseCard;
  sessionCurrent: () => boolean;
  onClose: () => void;
}) {
  const [holes, setHoles] = useState<number[]>();
  const [indexFailed, setIndexFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [visibleHoles, setVisibleHoles] = useState<number[]>([]);
  const [selectedHole, setSelectedHole] = useState<number>();
  const [previews, setPreviews] = useState<Record<number, Preview | null>>({});
  const results = useRef(new Map<number, Preview | null>());
  const courseId = 'golfbert-preview-' + layout.id;
  const onViewableItemsChanged = useCallback(({viewableItems}: {viewableItems: {item: number}[]}) => {
    const next = viewableItems.slice(0, maxVisiblePreviews).map(item => item.item);
    setVisibleHoles(current => current.join(',') === next.join(',') ? current : next);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    readGolfbertMappedHoles(layout.id, controller.signal).then(numbers => {
      if (controller.signal.aborted || !sessionCurrent()) return;
      setHoles(numbers);
      setVisibleHoles(numbers.slice(0, 3));
    }).catch(() => {
      if (!controller.signal.aborted && sessionCurrent()) setIndexFailed(true);
    });
    return () => controller.abort();
  }, [layout.id, attempt, sessionCurrent]);

  useEffect(() => {
    const controller = new AbortController();
    const wanted = selectedHole === undefined ? visibleHoles : [selectedHole];
    void (async () => {
      for (const number of wanted) {
        if (controller.signal.aborted || !sessionCurrent()) return;
        if (results.current.has(number)) continue;
        let data: Preview | null = null;
        try {
          data = await readGolfbertPreviewHole(courseId, number, undefined, layout.label, controller.signal);
        } catch {
          // Keep the numbered row usable if its thumbnail request fails.
        }
        if (controller.signal.aborted || !sessionCurrent()) return;
        results.current.set(number, data);
        setPreviews(current => ({...current, [number]: data}));
      }
    })();
    return () => controller.abort();
  }, [courseId, layout.label, selectedHole, sessionCurrent, visibleHoles]);

  const openHole = (number: number) => {
    if (results.current.get(number) === null) {
      results.current.delete(number);
      setPreviews(current => {
        const next = {...current};
        delete next[number];
        return next;
      });
    }
    setSelectedHole(number);
  };
  const holeFacts = (hole: number) => {
    // Match the component's local map number to the verified card's round order.
    const row = teeCard && hole <= 9 && teeCard.holes[hole - 1 + (layout.teeOffset ?? 0)];
    if (!row) return 'Mapped hole';
    const handicap = localHoleStrokeIndex(row);
    return `Par ${row.par} · ${row.yards} yd${handicap ? ` · Hcp ${handicap}` : ''}`;
  };
  const back = selectedHole === undefined ? onClose : () => setSelectedHole(undefined);
  return <Modal visible onRequestClose={back}>
    <SafeAreaView style={{flex: 1, backgroundColor: colors.surface}}>
      <Pressable accessibilityRole="button" onPress={back}
        style={{minHeight: minimumTouch, justifyContent: 'center', paddingHorizontal: spacing.md}}>
        <Text style={{...typography.action, color: colors.forest}}>
          {selectedHole === undefined ? 'Back to Course' : 'Back to mapped holes'}
        </Text>
      </Pressable>
      <View style={{flex: 1, display: selectedHole === undefined ? 'flex' : 'none'}}>
        <FlatList data={holes ?? []} keyExtractor={String} initialNumToRender={3}
          maxToRenderPerBatch={3} windowSize={3} onViewableItemsChanged={onViewableItemsChanged}
          contentContainerStyle={{padding: spacing.md, gap: spacing.sm}}
          ListHeaderComponent={<Text accessibilityRole="header" style={typography.section}>{layout.label}</Text>}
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
              gap: spacing.sm, borderRadius: radii.card, borderWidth: 1, borderColor: colors.gold}}>
            <View style={{flex: 1, gap: spacing.xs}}>
              <Text style={{fontFamily: editorialFont, fontSize: 20, color: colors.forest}}>Hole {item}</Text>
              <Text style={typography.caption}>{holeFacts(item)}</Text>
            </View>
            <View style={{width: previewWidth, height: previewHeight, backgroundColor: colors.mist,
              borderRadius: radii.control, overflow: 'hidden'}}>
              <Thumbnail data={previews[item]}/>
            </View>
            <Text style={{...typography.action, color: colors.forest}}>›</Text>
          </Pressable>}/>
      </View>
      {selectedHole !== undefined && <>
        {teeCard && <Text style={{...typography.caption, paddingHorizontal: spacing.md}}>
          {teeCard.teeName} · {holeFacts(selectedHole)}
        </Text>}
        <ScorecardHoleAerial courseId={courseId} hole={selectedHole}
        par={null} yards={0} teeName="" courseName={layout.label} fitAvailableHeight mapOnly
        paidPreview={selectedHole in previews ? {data: previews[selectedHole] ?? undefined} : undefined}/>
      </>}
    </SafeAreaView>
  </Modal>;
}
