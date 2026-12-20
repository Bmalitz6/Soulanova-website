import React, { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { colors, minimumTouch, radii, spacing, typography } from '../design/tokens';
import { displayFont } from '../design/styles';
import { fieldRoundHoleCount, fieldRoundIsFullyScored, fieldRoundTotals, isGreenInRegulation, type FieldHole, type FieldRound } from './fieldRound';
import { golfScoreLabel, parseHoleScoreDraft, parsePuttFeet, sanitizeScoreDraft } from './scoreInput';
export const quickRoundScoringEnabled = (channel = process.env.EXPO_PUBLIC_SOULANOVA_CHANNEL) => channel === 'v2-internal-testflight' || channel === 'v2-external-testflight';
const paper = '#F5F2E9';
const missing = '—';
const fairways = [{ value: 'left', glyph: '↖', label: 'Left' }, { value: 'hit', glyph: '✓', label: 'Hit' }, { value: 'right', glyph: '↗', label: 'Right' }, { value: 'na', glyph: '—', label: 'Skip' }] as const;
const relative = (score: number | null) => score === null ? missing : score === 0 ? 'E' : score > 0 ? `+${score}` : String(score);
const girKnown = (hole: FieldHole) => hole.par !== null && hole.strokes !== null && hole.putts !== null;
export type QuickScorePatch = Pick<FieldHole, 'strokes' | 'putts' | 'penalties' | 'bunkerShots' | 'puttFeet' | 'teeClubId' | 'fairway'>;
function RoundHeader({ round, title, detail, badge, backLabel, onBack }: {
    round: FieldRound;
    title: string;
    detail: string;
    badge?: React.ReactNode;
    backLabel: string;
    onBack: () => void;
}) {
    return <View style={styles.header}>
  <View style={styles.nav}><Pressable accessibilityRole="button" onPress={onBack} style={styles.navBack}><Text style={styles.navText}>‹ {backLabel}</Text></Pressable><Text style={styles.wordmark}>SOULGOLF</Text></View>
  <Text style={styles.eyebrow}>{round.courseName} · {round.teeName}</Text>
  <View style={styles.headerRow}><View style={{ flex: 1, minWidth: 0, gap: 4 }}><Text accessibilityRole="header" style={styles.title}>{title}</Text><Text style={styles.caption}>{detail}</Text></View>{badge}</View>
 </View>;
}
function Button({ title, onPress, disabled = false, kind = 'primary' }: {
    title: string;
    onPress: () => void;
    disabled?: boolean;
    kind?: 'primary' | 'secondary' | 'destructive';
}) {
    return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={[styles.button, kind === 'primary' ? styles.primary : kind === 'secondary' ? styles.secondary : styles.destructive, disabled && styles.disabled]}><Text style={[styles.buttonText, kind === 'primary' ? { color: colors.onDark } : kind === 'destructive' ? { color: colors.error } : { color: colors.teal }]}>{title}</Text></Pressable>;
}
function NumericDetail({ label, value, onChange, text = false }: {
    label: string;
    value: string;
    onChange: (value: string) => void;
    text?: boolean;
}) {
    return <View style={{ flexGrow: 1, flexBasis: '45%', minWidth: 118, gap: 5 }}><Text style={styles.caption}>{label}</Text><TextInput accessibilityLabel={label} value={value} onChangeText={onChange} keyboardType={text ? 'default' : 'numeric'} maxLength={text ? 100 : 2} style={styles.input}/></View>;
}
export function QuickHoleEntry({ round, hole, busy, status, error, onSave, onBack, onViewCard, onDirtyChange, onTrackShot }: {
    round: FieldRound;
    hole: FieldHole;
    busy: boolean;
    status: string;
    error: string;
    onSave: (patch: QuickScorePatch) => Promise<boolean>;
    onBack: () => void;
    onViewCard: () => void;
    onDirtyChange: (dirty: boolean) => void;
    onTrackShot?: () => void;
}) {
    const [strokes, setStrokes] = useState(hole.strokes === null ? '' : String(hole.strokes));
    const [putts, setPutts] = useState(hole.putts === null ? '' : String(hole.putts));
    const [fairway, setFairway] = useState(hole.fairway);
    const [penalties, setPenalties] = useState(String(hole.penalties));
    const [bunkerShots, setBunkerShots] = useState(String(hole.bunkerShots));
    const [teeClubId, setTeeClubId] = useState(hole.teeClubId);
    const [feet, setFeet] = useState((hole.puttFeet ?? []).join(', '));
    const [details, setDetails] = useState(false), [localError, setLocalError] = useState(''), [saving, setSaving] = useState(false);
    const dirty = useRef(false), savingRef = useRef(false), positioned = useRef(false), scoreRail = useRef<React.ComponentRef<typeof ScrollView>>(null), puttRail = useRef<React.ComponentRef<typeof ScrollView>>(null), puttPositioned = useRef(false);
    const { fontScale } = useWindowDimensions(), cardWidth = Math.max(68, Math.ceil(58 * fontScale)), puttWidth = Math.max(46, Math.ceil(36 * fontScale));
    useEffect(() => () => onDirtyChange(false), [onDirtyChange]);
    const changed = () => { dirty.current = true; onDirtyChange(true); setLocalError(''); };
    const leave = (action: () => void) => {
        if (savingRef.current || busy)
            return;
        if (!dirty.current) {
            action();
            return;
        }
        Alert.alert('Leave the score entry?', 'Your changes to this hole have not been saved.', [{ text: 'Keep editing', style: 'cancel' }, { text: 'Discard changes', style: 'destructive', onPress: () => { onDirtyChange(false); action(); } }]);
    };
    const save = async () => {
        if (savingRef.current || busy)
            return;
        const parsed = parseHoleScoreDraft({ strokes, putts, penalties, bunkerShots });
        if (!parsed.ok) {
            setLocalError(parsed.field === 'strokes' ? 'Choose the number of strokes.' : parsed.field === 'putts' ? 'Choose 0–10 putts, no greater than strokes.' : parsed.field === 'penalties' ? 'Enter 0–10 penalty strokes.' : 'Enter 0–10 sand shots.');
            return;
        }
        const puttFeet = parsePuttFeet(feet);
        if (puttFeet === null) {
            setLocalError('Enter up to 10 putt distances, in feet, separated by commas.');
            return;
        }
        savingRef.current = true;
        setSaving(true);
        onDirtyChange(true);
        try {
            const saved = await onSave({ strokes: parsed.strokes, putts: parsed.putts, penalties: parsed.penalties, bunkerShots: parsed.bunkerShots, puttFeet, teeClubId, fairway });
            if (saved) {
                dirty.current = false;
                onDirtyChange(false);
            }
        }
        finally {
            savingRef.current = false;
            setSaving(false);
        }
    };
    const draft = { ...hole, strokes: strokes === '' ? null : Number(strokes), putts: putts === '' ? null : Number(putts) };
    const hasGir = girKnown(draft) && draft.putts! <= draft.strokes!;
    const locked = busy || saving;
    return <View style={styles.screen}>
  <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: spacing.lg, paddingBottom: spacing.lg }}>
   <RoundHeader round={round} title={`Hole ${hole.number}`} detail={[`Hole ${hole.number} of ${fieldRoundHoleCount(round)}`, hole.strokeIndex !== undefined ? `Handicap ${hole.strokeIndex}` : null, hole.yards !== undefined ? `${hole.yards} yd` : null].filter(Boolean).join(' · ')} backLabel="Back" onBack={() => leave(onBack)} badge={<View style={styles.parBadge}><Text style={styles.parValue}>{hole.par ?? missing}</Text><Text style={styles.parLabel}>PAR</Text></View>}/>
   <View style={styles.content}>
    <View style={styles.labelRow}><Text accessibilityRole="header" style={styles.groupTitle}>Strokes</Text><Text style={styles.caption}>{strokes ? golfScoreLabel(Number(strokes), hole.par) : 'Tap score'}</Text></View>
    <ScrollView ref={scoreRail} horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.rail} onContentSizeChange={() => { if (positioned.current)
        return; positioned.current = true; const target = Number(strokes) || hole.par || 1; scoreRail.current?.scrollTo({ x: Math.max(0, target - 3) * (cardWidth + 8), animated: false }); }}>
     {Array.from({ length: 30 }, (_, i) => i + 1).map(score => { const selected = strokes === String(score), label = golfScoreLabel(score, hole.par); return <Pressable key={score} accessibilityRole="button" accessibilityLabel={`${score} ${score === 1 ? 'stroke' : 'strokes'}${label ? `, ${label === 'Ace' ? 'hole in one' : label}` : ''}`} accessibilityState={{ selected, disabled: locked }} disabled={locked} onPress={() => { changed(); setStrokes(String(score)); if (putts !== '' && Number(putts) > score)
        setPutts(''); }} style={[styles.scoreChoice, { width: cardWidth }, selected && styles.selected]}><View style={[styles.scoreGlyph, hole.par !== null && score < hole.par && styles.underPar, hole.par !== null && score > hole.par && styles.overPar]}><Text style={[styles.scoreNumber, selected && styles.selectedText]}>{score}</Text></View>{label ? <Text style={[styles.choiceLabel, selected && styles.selectedText]}>{label}</Text> : null}</Pressable>; })}
    </ScrollView>
    <View style={styles.labelRow}><Text accessibilityRole="header" style={styles.groupTitle}>Putts</Text><Pressable accessibilityRole="button" accessibilityLabel="Clear putts" style={{ minHeight: minimumTouch, justifyContent: 'center' }} disabled={locked} onPress={() => { changed(); setPutts(''); }}><Text style={styles.navText}>Optional · Clear</Text></Pressable></View>
    <ScrollView ref={puttRail} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.rail} onContentSizeChange={() => { if (puttPositioned.current)
        return; puttPositioned.current = true; puttRail.current?.scrollTo({ x: Math.max(0, Number(putts) - 3) * (puttWidth + 8), animated: false }); }}>
     {Array.from({ length: 11 }, (_, putt) => { const selected = putts === String(putt), unavailable = strokes !== '' && putt > Number(strokes); return <Pressable key={putt} accessibilityRole="button" accessibilityLabel={`${putt} ${putt === 1 ? 'putt' : 'putts'}`} accessibilityState={{ selected, disabled: locked || unavailable }} disabled={locked || unavailable} onPress={() => { changed(); setPutts(String(putt)); }} style={[styles.puttChoice, { width: puttWidth }, selected && styles.selected, unavailable && styles.disabled]}><Text style={[styles.puttNumber, selected && styles.selectedText]}>{putt}</Text></Pressable>; })}
    </ScrollView>
    {hole.par === 3 ? <Text style={styles.caption}>Fairway · Not applicable on a par 3</Text> : <><Text accessibilityRole="header" style={styles.groupTitle}>Fairway</Text><View style={styles.fairwayRow}>{fairways.map(option => { const selected = fairway === option.value; return <Pressable key={option.value} accessibilityRole="button" accessibilityLabel={`Fairway ${option.label}`} accessibilityState={{ selected, disabled: locked }} disabled={locked} onPress={() => { changed(); setFairway(option.value); }} style={[styles.fairwayChoice, selected && styles.selected]}><Text style={[styles.fairwayGlyph, selected && styles.selectedText]}>{option.glyph}</Text><Text style={[styles.choiceLabel, selected && styles.selectedText]}>{option.label}</Text></Pressable>; })}</View></>}
    {hasGir ? <View style={styles.gir}><Text style={styles.girText}>{isGreenInRegulation(draft) ? '✓ Green in regulation' : '— Green missed in regulation'}</Text></View> : null}
    <View style={styles.details}>
     <Pressable accessibilityRole="button" accessibilityState={{ expanded: details }} onPress={() => setDetails(value => !value)} style={styles.detailsHeader}><Text style={styles.detailsTitle}>More scoring details</Text><Text style={styles.detailsTitle}>{details ? '⌃' : '⌄'}</Text></Pressable>
     {details ? <View style={styles.detailsBody}>
      <NumericDetail label="Penalty strokes" value={penalties} onChange={value => { changed(); setPenalties(sanitizeScoreDraft(value)); }}/>
      <NumericDetail label="Sand shots" value={bunkerShots} onChange={value => { changed(); setBunkerShots(sanitizeScoreDraft(value)); }}/>
      <NumericDetail label="Tee club" value={teeClubId} text onChange={value => { changed(); setTeeClubId(value); }}/>
      <NumericDetail label="Putt distances (ft)" value={feet} text onChange={value => { changed(); setFeet(value); }}/>
     </View> : null}
    </View>
    {onTrackShot && <Button title="Track shot" kind="secondary" disabled={locked} onPress={onTrackShot}/>}
    {!!status && <Text accessibilityLiveRegion="polite" style={styles.caption}>{status}</Text>}
    {!!(localError || error) && <Text accessibilityRole="alert" style={styles.error}>{localError || error}</Text>}
   </View>
  </ScrollView>
  <View style={styles.footer}><Button title={locked ? 'Saving…' : `Save hole ${hole.number}`} disabled={locked} onPress={() => void save()}/><Button title="View scorecard" kind="secondary" disabled={locked} onPress={() => leave(onViewCard)}/></View>
 </View>;
}
const rows = [
    { label: 'Handicap', value: (hole: FieldHole) => hole.strokeIndex ?? missing },
    { label: 'Par', value: (hole: FieldHole) => hole.par ?? missing },
    { label: 'Score', value: (hole: FieldHole) => hole.strokes ?? missing },
    { label: 'Putts', value: (hole: FieldHole) => hole.putts ?? missing },
    { label: 'GIR', value: (hole: FieldHole) => girKnown(hole) ? (isGreenInRegulation(hole) ? '✓' : '×') : missing },
    { label: 'Fairway', value: (hole: FieldHole) => fairways.find(option => option.value === hole.fairway)?.glyph ?? missing },
];
export function RoundScoreGrid(props: {
    round: FieldRound;
    highlight?: number;
    onSelectHole?: (hole: number) => void;
}) {
    return <RoundScoreGridContent key={`${props.round.id}:${props.highlight ?? 'history'}`} {...props}/>;
}
function RoundScoreGridContent({ round, highlight, onSelectHole }: {
    round: FieldRound;
    highlight?: number;
    onSelectHole?: (hole: number) => void;
}) {
    const [nine, setNine] = useState(highlight !== undefined && highlight > 9 ? 1 : 0);
    const { fontScale } = useWindowDimensions(), rowHeight = Math.max(44, Math.ceil(32 * fontScale)), columnWidth = Math.max(48, Math.ceil(38 * fontScale)), labelWidth = Math.max(102, Math.ceil(78 * fontScale));
    const rail = useRef<React.ComponentRef<typeof ScrollView>>(null), count = fieldRoundHoleCount(round);
    const visible = round.holes.slice(nine * 9, Math.min(count, nine * 9 + 9));
    return <View style={{ gap: spacing.sm }}>
  {count === 18 ? <View style={styles.tabs}>{[0, 1].map(index => <Pressable key={index} accessibilityRole="tab" accessibilityState={{ selected: nine === index }} onPress={() => { setNine(index); rail.current?.scrollTo({ x: 0, animated: false }); }} style={[styles.tab, nine === index && styles.activeTab]}><Text style={styles.tabText}>{index === 0 ? 'Front 9' : 'Back 9'}</Text></Pressable>)}</View> : null}
  <View style={styles.table}>
   <View style={styles.tableHeader}><Text style={styles.detailsTitle}>Hole-by-hole</Text><Text style={styles.caption}>Swipe to see more ›</Text></View>
   <View style={{ flexDirection: 'row' }}>
    <View style={{ width: labelWidth }}><View style={[styles.cell, styles.numberHeading, { height: rowHeight, alignItems: 'flex-start' }]}><Text style={styles.numberText}>Hole</Text></View>{rows.map(row => <View key={row.label} style={[styles.cell, { height: rowHeight, alignItems: 'flex-start' }]}><Text style={styles.rowLabel}>{row.label}</Text></View>)}</View>
    <ScrollView horizontal ref={rail} showsHorizontalScrollIndicator={false} onContentSizeChange={() => { if (highlight !== undefined && visible.some(hole => hole.number === highlight)) {
        rail.current?.scrollTo({ x: Math.max(0, (highlight - 1 - nine * 9 - 2) * columnWidth), animated: false });
    } }} contentContainerStyle={{ flexDirection: 'row' }}>
     {visible.map(hole => {
            const focused = hole.number === highlight;
            return <View key={hole.number} style={{ width: columnWidth }}>
      <Pressable accessibilityRole={onSelectHole ? 'button' : undefined} accessibilityLabel={`Hole ${hole.number}${focused ? ', selected' : ''}`} accessibilityState={{ selected: focused }} disabled={!onSelectHole} onPress={() => onSelectHole?.(hole.number)} style={[styles.cell, styles.numberHeading, { height: rowHeight }, focused && styles.activeHeading]}><Text style={styles.numberText}>{hole.number}</Text></Pressable>
      {rows.map(row => <Pressable key={row.label} accessibilityRole={onSelectHole ? 'button' : undefined} accessibilityLabel={`Hole ${hole.number}, ${row.label} ${row.value(hole)}`} disabled={!onSelectHole} onPress={() => onSelectHole?.(hole.number)} style={[styles.cell, { height: rowHeight }, focused && styles.activeCell]}><Text style={[styles.cellText, row.label === 'Score' && { fontWeight: '800' }]}>{row.value(hole)}</Text></Pressable>)}
     </View>;
        })}
    </ScrollView>
   </View>
   {onSelectHole ? <View style={styles.tableHeader}><Text style={styles.caption}>{highlight !== undefined ? `Hole ${highlight} highlighted` : ''}</Text><Text style={styles.caption}>Tap a hole to edit</Text></View> : null}
  </View>
 </View>;
}
export function QuickRoundScorecard({ round, highlight, busy, status, error, onSelectHole, onBack, onPlay, onFinish, onExit }: {
    round: FieldRound;
    highlight: number;
    busy: boolean;
    status: string;
    error: string;
    onSelectHole: (hole: number) => void;
    onBack: () => void;
    onPlay: () => void;
    onFinish: () => void;
    onExit: () => void;
}) {
    const [expanded, setExpanded] = useState(false);
    const count = fieldRoundHoleCount(round), totals = fieldRoundTotals(round), finished = !!round.completedAt, allScored = fieldRoundIsFullyScored(round), playingHole = round.currentHole ?? highlight;
    const played = round.holes.slice(0, count).filter(hole => hole.strokes !== null);
    const gir = played.filter(girKnown), fairway = played.filter(hole => (hole.par === 4 || hole.par === 5) && hole.fairway !== 'na');
    const rate = (hits: number, attempts: number) => attempts ? `${Math.round(100 * hits / attempts)}%` : missing;
    return <View style={styles.screen}>
  <ScrollView contentContainerStyle={{ gap: spacing.lg, paddingBottom: spacing.lg }}>
   <RoundHeader round={round} title="Scorecard" detail={finished ? 'Completed round' : `${totals.played} of ${count} holes scored`} backLabel="Hole" onBack={onBack}/>
   <View style={styles.content}>
    <View style={styles.metrics}>{[{ label: 'Strokes', value: totals.played ? totals.strokes : missing }, { label: 'To par', value: totals.played ? relative(totals.relativeToPar) : missing }, { label: 'Putts', value: totals.putts ?? missing }].map((metric, i) => <View key={metric.label} style={[styles.metric, i > 0 && styles.divider]}><Text style={styles.metricNumber}>{metric.value}</Text><Text style={styles.caption}>{metric.label}</Text></View>)}</View>
    <RoundScoreGrid round={round} highlight={highlight} onSelectHole={busy ? undefined : onSelectHole}/>
    <View style={styles.details}><Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => setExpanded(value => !value)} style={styles.detailsHeader}><Text style={styles.detailsTitle}>Round statistics</Text><Text style={styles.detailsTitle}>{expanded ? '⌃' : '⌄'}</Text></Pressable>{expanded ? <View style={styles.detailsBody}><View style={styles.stat}><Text style={styles.metricNumber}>{rate(gir.filter(isGreenInRegulation).length, gir.length)}</Text><Text style={styles.caption}>Greens in regulation</Text></View><View style={styles.stat}><Text style={styles.metricNumber}>{rate(fairway.filter(hole => hole.fairway === 'hit').length, fairway.length)}</Text><Text style={styles.caption}>Fairways hit</Text></View><View style={styles.stat}><Text style={styles.metricNumber}>{played.reduce((sum, hole) => sum + hole.penalties, 0)}</Text><Text style={styles.caption}>Penalty strokes</Text></View><View style={styles.stat}><Text style={styles.metricNumber}>{played.reduce((sum, hole) => sum + hole.bunkerShots, 0)}</Text><Text style={styles.caption}>Sand shots</Text></View></View> : null}</View>
    {!!status && <Text accessibilityLiveRegion="polite" style={styles.caption}>{status}</Text>}{!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
   </View>
  </ScrollView>
  <View style={styles.footer}>{finished ? <Button title="Done" onPress={onExit} disabled={busy}/> : allScored ? <><Button title="Complete round" onPress={onFinish} disabled={busy}/><Button kind="secondary" title="Keep round" onPress={onExit} disabled={busy}/></> : <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}><View style={{ flexGrow: 1, flexBasis: 106 }}><Button kind="destructive" title="End round" onPress={onFinish} disabled={busy}/></View><View style={{ flexGrow: 1, flexBasis: 155 }}><Button title={`Play hole ${playingHole} ›`} onPress={onPlay} disabled={busy}/></View></View>}</View>
 </View>;
}
const styles = StyleSheet.create({
    screen: { flex: 1, minHeight: 0, backgroundColor: colors.canvas },
    header: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.lg, backgroundColor: paper, borderBottomWidth: 1, borderColor: '#E5DECC', gap: 6 },
    nav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', marginBottom: spacing.sm },
    navBack: { minHeight: minimumTouch, justifyContent: 'center' },
    navText: { ...typography.action, color: colors.teal },
    wordmark: { fontSize: 13, fontWeight: '800', letterSpacing: 1.6, color: colors.teal },
    headerRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
    eyebrow: { ...typography.eyebrow, color: colors.gold, textTransform: 'uppercase' },
    title: { fontSize: 30, lineHeight: 37, fontFamily: displayFont, color: colors.forest, fontWeight: '700' },
    caption: { ...typography.caption, color: colors.muted },
    parBadge: { minWidth: 61, paddingVertical: 8, paddingHorizontal: 12, alignItems: 'center', borderRadius: 14, backgroundColor: colors.forest },
    parValue: { fontSize: 25, fontWeight: '800', fontVariant: ['tabular-nums'], color: colors.onDark },
    parLabel: { fontSize: 11, fontWeight: '700', color: colors.onDark },
    content: { paddingHorizontal: spacing.md, gap: spacing.sm },
    labelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
    groupTitle: { fontSize: 18, lineHeight: 25, color: colors.forest, fontWeight: '700' },
    rail: { gap: 8, paddingVertical: 2, paddingRight: 2 },
    scoreChoice: { minHeight: 82, paddingVertical: 7, paddingHorizontal: 4, backgroundColor: colors.surface, borderRadius: radii.control, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center', gap: 3 },
    selected: { backgroundColor: colors.forest, borderColor: colors.gold, borderWidth: 2 },
    selectedText: { color: colors.onDark },
    scoreGlyph: { minWidth: 36, minHeight: 37, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center' },
    underPar: { borderRadius: 99, borderWidth: 1, borderColor: '#9BAF9E' },
    overPar: { borderRadius: 6, borderWidth: 1, borderColor: '#C2A46A' },
    scoreNumber: { fontSize: 25, fontWeight: '800', color: colors.forest, fontVariant: ['tabular-nums'] },
    choiceLabel: { fontSize: 12, fontWeight: '700', color: colors.muted, textAlign: 'center' },
    puttChoice: { minHeight: 48, paddingHorizontal: 3, justifyContent: 'center', alignItems: 'center', borderRadius: 12, borderColor: colors.line, borderWidth: 1, backgroundColor: colors.surface },
    puttNumber: { fontSize: 21, fontWeight: '700', fontVariant: ['tabular-nums'], color: colors.forest },
    fairwayRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
    fairwayChoice: { flexGrow: 1, flexBasis: '20%', minWidth: 58, minHeight: 64, padding: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface, borderColor: colors.line, borderWidth: 1, borderRadius: radii.control, gap: 2 },
    fairwayGlyph: { fontSize: 25, fontWeight: '600', color: colors.teal },
    gir: { backgroundColor: colors.mist, padding: 10, borderRadius: 10 },
    girText: { ...typography.action, color: colors.forest },
    details: { borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, borderRadius: radii.control, overflow: 'hidden' },
    detailsHeader: { minHeight: minimumTouch, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, paddingVertical: 9, gap: 8 },
    detailsTitle: { ...typography.action, color: colors.forest },
    detailsBody: { borderTopWidth: 1, borderColor: colors.line, padding: 12, flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
    input: { minHeight: minimumTouch, paddingHorizontal: 8, borderRadius: 10, borderWidth: 1, borderColor: colors.controlBorder, color: colors.ink, backgroundColor: colors.canvas },
    footer: { padding: spacing.md, gap: 8, borderTopWidth: 1, borderColor: colors.line, backgroundColor: colors.canvas },
    button: { minHeight: 48, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12, paddingVertical: 8, borderRadius: radii.control, borderWidth: 1 },
    primary: { backgroundColor: colors.forest, borderColor: colors.gold },
    secondary: { backgroundColor: colors.canvas, borderColor: colors.line },
    destructive: { backgroundColor: '#FCEDEA', borderColor: '#D7ADA4' },
    buttonText: { ...typography.action, textAlign: 'center' },
    disabled: { opacity: .48 },
    error: { ...typography.body, color: colors.error },
    metrics: { flexDirection: 'row', borderRadius: 16, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, paddingVertical: 12 },
    metric: { flex: 1, minWidth: 0, alignItems: 'center', justifyContent: 'center', gap: 3, paddingHorizontal: 4 },
    divider: { borderLeftWidth: 1, borderColor: colors.line },
    metricNumber: { fontSize: 25, fontWeight: '800', fontVariant: ['tabular-nums'], color: colors.forest },
    tabs: { flexDirection: 'row', gap: 4, backgroundColor: colors.mist, padding: 4, borderRadius: 12 },
    tab: { flex: 1, minHeight: minimumTouch, alignItems: 'center', justifyContent: 'center', borderRadius: 8, paddingHorizontal: 6 },
    activeTab: { backgroundColor: colors.surface },
    tabText: { ...typography.action, color: colors.forest },
    table: { backgroundColor: colors.surface, borderRadius: 16, borderWidth: 1, borderColor: colors.line, overflow: 'hidden' },
    tableHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 10, gap: 6, flexWrap: 'wrap' },
    cell: { justifyContent: 'center', alignItems: 'center', paddingHorizontal: 4, borderBottomWidth: 1, borderRightWidth: 1, borderColor: colors.line },
    rowLabel: { ...typography.caption, color: colors.muted, fontWeight: '700', paddingLeft: 5 },
    numberHeading: { backgroundColor: colors.forest, borderColor: '#3D6054' },
    numberText: { ...typography.action, color: colors.onDark, paddingLeft: 2, fontVariant: ['tabular-nums'] },
    activeHeading: { backgroundColor: colors.teal, borderBottomWidth: 3, borderBottomColor: colors.gold },
    activeCell: { backgroundColor: colors.mist },
    cellText: { ...typography.body, color: colors.forest, fontWeight: '600', fontVariant: ['tabular-nums'] },
    stat: { flexGrow: 1, flexBasis: '45%', minWidth: 100, alignItems: 'center', gap: 4, paddingVertical: 6 },
});
