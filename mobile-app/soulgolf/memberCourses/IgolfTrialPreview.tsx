import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Modal, Pressable, SafeAreaView, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import Svg, { Circle, Polygon } from 'react-native-svg';
import { colors, minimumTouch, radii, spacing, typography } from '../../design/tokens';
import { supabase } from '../../supabase';
import { golfMemberBetaEnabled } from '../internalTestFlightPolicy';
import { orientedHoleViewport } from '../satellite/holeViewport';
import type { MapPoint } from '../satellite/model';

type Layout = { id: string; club: string; name: string; holes: 9 | 18 };
type HoleFacts = { number: number; yards: number; par: number; strokeIndex: number | null };
type ShapeKind = 'Perimeter' | 'Fairway' | 'Water' | 'Bunker' | 'Teebox' | 'Green';
type HoleMap = { number: number; tee: MapPoint; green: MapPoint; outlines: { kind: ShapeKind; points: MapPoint[] }[] };
type TrialCatalog = { layouts: Layout[]; expires: number };
type TrialLayout = { layout: Layout; tees: { id: string; name: string; group: string; holes: HoleFacts[] }[]; maps: HoleMap[]; expires: number };
const fills: Record<ShapeKind, string> = {
  Perimeter: '#49694d', Fairway: '#8fae68', Water: '#6397ac',
  Bunker: '#e7ca93', Teebox: '#9cba70', Green: '#b5d47c',
};
const enabled = golfMemberBetaEnabled && process.env.EXPO_PUBLIC_SOULGOLF_IGOLF_TRIAL === 'true';

async function readTrial<T>(member: string, body: Record<string, string>, signal: AbortSignal): Promise<T> {
  if (!enabled || !supabase || (await supabase.auth.getSession()).data.session?.user.id !== member || signal.aborted) {
    throw Error('Trial unavailable');
  }
  const { data, error } = await supabase.functions.invoke<T>('soulgolf-igolf-trial', { body, signal });
  if (error || !data || signal.aborted || (await supabase.auth.getSession()).data.session?.user.id !== member) {
    throw Error('Trial unavailable');
  }
  return data;
}

function Action({ title, onPress, selected }: { title: string; onPress: () => void; selected?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityState={selected === undefined ? undefined : { selected }}
    onPress={onPress} style={{ minHeight: minimumTouch, justifyContent: 'center', padding: spacing.sm,
      borderRadius: radii.control, borderWidth: 1, borderColor: colors.gold, backgroundColor: selected ? colors.forest : colors.surface }}>
    <Text style={{ ...typography.action, color: selected ? colors.surface : colors.forest }}>{title}</Text>
  </Pressable>;
}

function TrialHoleMap({ map }: { map: HoleMap }) {
  const { width } = useWindowDimensions();
  const mapWidth = Math.max(180, Math.min(width - 64, 500));
  const height = 410;
  const viewport = orientedHoleViewport([map.tee, map.green], mapWidth, height, 'vertical',
    { top: 20, right: 20, bottom: 20, left: 20 }, map.outlines.flatMap(shape => shape.points));
  if (!viewport) return <Text style={typography.body}>2D map unavailable for this hole.</Text>;
  const green = viewport.project(map.green);
  return <Svg width={mapWidth} height={height} viewBox={`0 0 ${mapWidth} ${height}`}
    accessible accessibilityLabel={`iGolf 2D map of hole ${map.number}`}
    style={{ alignSelf: 'center', backgroundColor: '#284d3b', borderRadius: radii.card }}>
    {map.outlines.map((outline, index) => <Polygon key={index}
      points={outline.points.map(point => { const p = viewport.project(point); return `${p.x},${p.y}`; }).join(' ')}
      fill={fills[outline.kind]} stroke="#e4efc86a" strokeWidth={outline.kind === 'Perimeter' ? 1 : 0.7}/>)}
    <Circle cx={green.x} cy={green.y} r={3.5} fill="#fdfaf0" stroke="#284d3b" strokeWidth={1}/>
  </Svg>;
}

export function IgolfTrialPreview({ member, current }: { member?: string; current: () => boolean }) {
  const [catalog, setCatalog] = useState<TrialCatalog>();
  const [open, setOpen] = useState(false);
  const [layout, setLayout] = useState<TrialLayout>();
  const [teeId, setTeeId] = useState<string>();
  const [hole, setHole] = useState<number>();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const operation = useRef<AbortController | null>(null);
  const close = () => {
    operation.current?.abort();
    operation.current = null;
    setOpen(false);
    setLayout(undefined);
    setHole(undefined);
    setPending(false);
    setMessage('');
  };
  useEffect(() => {
    if (!enabled || !member || !current()) return;
    const controller = new AbortController();
    void readTrial<TrialCatalog>(member, { action: 'catalog' }, controller.signal).then(result => {
      if (!controller.signal.aborted && current() && result.expires > Date.now() && result.layouts.length) setCatalog(result);
    }).catch(() => {});
    const app = AppState.addEventListener('change', state => { if (state !== 'active') close(); });
    return () => { controller.abort(); operation.current?.abort(); app.remove(); };
  }, [member, current]);
  useEffect(() => {
    if (!catalog) return;
    const expiration = setInterval(() => {
      if (catalog.expires <= Date.now()) { close(); setCatalog(undefined); }
    }, 30_000);
    return () => clearInterval(expiration);
  }, [catalog]);
  if (!catalog || !member || !current()) return null;

  const clubs = [...new Set(catalog.layouts.map(item => item.club))];
  const selectLayout = (choice: Layout) => {
    if (operation.current || !current() || catalog.expires <= Date.now()) return;
    const controller = new AbortController();
    operation.current = controller;
    setPending(true);
    setMessage('');
    void readTrial<TrialLayout>(member, { action: 'layout', id: choice.id }, controller.signal).then(result => {
      if (!current() || controller.signal.aborted || result.expires <= Date.now() || result.layout.id !== choice.id) return;
      setLayout(result);
      setTeeId(result.tees[0]?.id);
    }).catch(() => {
      if (!controller.signal.aborted && current()) setMessage('iGolf could not load this layout. Try selecting it again.');
    }).finally(() => {
      if (operation.current !== controller) return;
      operation.current = null;
      setPending(false);
    });
  };
  const tee = layout?.tees.find(option => option.id === teeId);
  const facts = tee?.holes.find(row => row.number === hole);
  const map = layout?.maps.find(row => row.number === hole);
  const details = (row: HoleFacts) => [
    `Par ${row.par}`, `${row.yards} yd`, row.strokeIndex === null ? undefined : `Hcp ${row.strokeIndex}`,
  ].filter(Boolean).join(' · ');
  const back = () => {
    if (hole !== undefined) setHole(undefined);
    else if (layout) setLayout(undefined);
    else close();
  };

  return <>
    <Action title="iGolf Trial" onPress={() => { if (catalog.expires > Date.now()) setOpen(true); }}/>
    <Modal visible={open} animationType="slide" onRequestClose={back}>
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.canvas }}>
        <ScrollView key={hole === undefined ? layout?.layout.id ?? 'catalog' : 'map'} contentContainerStyle={{ gap: spacing.sm, padding: spacing.md }}>
          <Action title={hole !== undefined ? 'Back to holes' : layout ? 'Choose another layout' : 'Back to Courses'} onPress={back}/>
          {!layout ? <>
            <Text accessibilityRole="header" style={typography.section}>iGolf Trial</Text>
            {pending && <ActivityIndicator accessibilityLabel="Loading the tee card and 2D maps"/>}
            {!!message && <Text accessibilityLiveRegion="polite" style={typography.body}>{message}</Text>}
            {clubs.map(club => <View key={club} style={{ gap: spacing.xs }}>
              <Text accessibilityRole="header" style={typography.action}>{club}</Text>
              {catalog.layouts.filter(item => item.club === club).map(choice =>
                <Action key={choice.id} title={`${choice.name} · ${choice.holes} holes`} onPress={() => selectLayout(choice)}/>)}
            </View>)}
          </> : <>
            <Text accessibilityRole="header" style={typography.section}>{layout.layout.club} · {layout.layout.name}</Text>
            {hole === undefined ? <>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
                {layout.tees.map(option => <Action key={option.id} title={`${option.name} · ${option.group}`}
                  selected={option.id === tee?.id} onPress={() => setTeeId(option.id)}/>)}
              </View>
              {tee?.holes.map(row => <Action key={row.number} title={`Hole ${row.number} · ${details(row)}`} onPress={() => setHole(row.number)}/>)}
            </> : <>
              <Text accessibilityRole="header" style={typography.action}>Hole {hole}</Text>
              {facts && <Text style={typography.body}>{tee?.name} · {details(facts)}</Text>}
              {map ? <TrialHoleMap map={map}/> : <Text style={typography.body}>2D map unavailable for this hole.</Text>}
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm }}>
                {hole > 1 && <Action title="Previous hole" onPress={() => setHole(hole - 1)}/>}
                {hole < layout.layout.holes && <Action title="Next hole" onPress={() => setHole(hole + 1)}/>}
              </View>
            </>}
            <Text style={{ ...typography.caption, color: colors.muted }}>Tee card and 2D map data · iGolf</Text>
          </>}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  </>;
}
