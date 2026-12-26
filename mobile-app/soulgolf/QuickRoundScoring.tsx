import React, { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { colors, minimumTouch, radii, spacing, typography } from '../design/tokens';
import { displayFont } from '../design/styles';
import { fieldRoundHoleCount, fieldRoundIsFullyScored, fieldRoundTotals, isGreenInRegulation, type FieldHole, type FieldRound } from './fieldRound';
import { golfScoreLabel, parseHoleScoreDraft, parsePuttFeet, sanitizeScoreDraft } from './scoreInput';
import {GolfCoreSourceLink} from './GolfCoreSourceLink';
import { v2ExperienceEnabled } from '../v2ReleasePolicy';
export const quickRoundScoringEnabled = v2ExperienceEnabled;
const paper = '#F5F2E9';
const missing = '—';
const fairways = [{ value: 'left', glyph: '↖', label: 'Left' }, { value: 'hit', glyph: '✓', label: 'Hit' }, { value: 'right', glyph: '↗', label: 'Right' }, { value: 'na', glyph: '—', label: 'Skip' }] as const;
const relative = (score: number | null) => score === null ? missing : score === 0 ? 'E' : score > 0 ? `+${score}` : String(score);
const girKnown = (hole: FieldHole) => hole.par !== null && hole.strokes !== null && hole.putts !== null;
export type QuickScorePatch = Pick<FieldHole, 'strokes' | 'putts' | 'penalties' | 'bunkerShots' | 'puttFeet' | 'teeClubId' | 'fairway'>;
function RoundHeader({ round, title, detail, backLabel, onBack, onViewCard }: {
    round: FieldRound;
    title: string;
    detail: string;
    backLabel: string;
    onBack: () => void;
    onViewCard?: () => void;
}) {
    return <View style={styles.header}>
  <View style={styles.nav}>
   <Pressable accessibilityRole="button" onPress={onBack} style={styles.navBack}><Text style={styles.navText}>‹ {backLabel}</Text></Pressable>
   <Text style={styles.wordmark}>SOULGOLF</Text>
   {onViewCard?<Pressable accessibilityRole="button" accessibilityLabel="View scorecard" onPress={onViewCard} style={[styles.navBack,{alignItems:'flex-end'}]}>
    <Text style={styles.navText}>Scorecard</Text>
   </Pressable>:<View style={{minWidth:72}}/>}
  </View>
  <Text style={styles.eyebrow}>{round.courseName} · {round.teeName}</Text>
  <Text accessibilityRole="header" style={styles.title}>{title}</Text>
  {!!detail&&<Text style={styles.caption}>{detail}</Text>}
  <GolfCoreSourceLink sourceURL={round.golfCoreSourceURL}/>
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
    const lowScore=Math.max(1,(hole.par??3)-2);
    const commonScores=Array.from({length:4},(_,index)=>lowScore+index);
    const [otherScore,setOtherScore]=useState(hole.strokes!==null&&!commonScores.includes(hole.strokes));
    const [otherPutts,setOtherPutts]=useState(hole.putts!==null&&hole.putts>5);
    const dirty = useRef(false), savingRef = useRef(false);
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
   <RoundHeader round={round} title={'Hole '+hole.number}
    detail={[hole.par===null?null:'Par '+hole.par,hole.yards===undefined?null:hole.yards+' yd',
      hole.strokeIndex===undefined?null:'Hcp '+hole.strokeIndex].filter(Boolean).join(' · ')}
    backLabel="Back" onBack={()=>leave(onBack)} onViewCard={()=>leave(onViewCard)}/>
   <View style={styles.content}>
    <View style={styles.labelRow}>
     <Text accessibilityRole="header" style={styles.groupTitle}>Strokes</Text>
     <Pressable accessibilityRole="button" accessibilityLabel="Other strokes" accessibilityState={{expanded:otherScore}}
       onPress={()=>setOtherScore(value=>!value)} disabled={locked} style={styles.smallAction}>
      <Text style={styles.navText}>{otherScore?'Hide':strokes&&!commonScores.includes(Number(strokes))?'Other · '+strokes:'Other'}</Text>
     </Pressable>
    </View>
    <View style={styles.choices}>
     {commonScores.map(score=>{
      const selected=Number(strokes)===score;
      const label=golfScoreLabel(score,hole.par);
      const spoken=score+(score===1?' stroke':' strokes')+(label?', '+(label==='Ace'?'hole in one':label):'');
      return <Pressable key={score} accessibilityRole="button" accessibilityLabel={spoken}
        accessibilityState={{selected,disabled:locked}} disabled={locked}
        onPress={()=>{
         changed();
         setStrokes(String(score));
         setOtherScore(false);
         if(putts!==''&&Number(putts)>score)setPutts('');
        }} style={[styles.scoreChoice,selected&&styles.selected]}>
       <View style={[styles.scoreGlyph,hole.par!==null&&score<hole.par&&styles.underPar,hole.par!==null&&score>hole.par&&styles.overPar]}>
        <Text style={[styles.scoreNumber,selected&&styles.selectedText]}>{score}</Text>
       </View>
       {!!label&&<Text style={[styles.choiceLabel,selected&&styles.selectedText]}>{label}</Text>}
      </Pressable>;
     })}
    </View>
    {otherScore&&<TextInput accessibilityLabel="Other number of strokes" placeholder="1–30 strokes"
      keyboardType="number-pad" maxLength={2} editable={!locked} value={strokes}
      onChangeText={value=>{changed();setStrokes(sanitizeScoreDraft(value));}} style={styles.input}/>}
    <View style={styles.labelRow}>
     <Text accessibilityRole="header" style={styles.groupTitle}>Putts</Text>
     <View style={{flexDirection:'row',gap:12}}>
      {putts!==''&&<Pressable accessibilityRole="button" accessibilityLabel="Clear putts"
        onPress={()=>{changed();setPutts('');setOtherPutts(false);}} disabled={locked} style={styles.smallAction}>
       <Text style={styles.navText}>Clear</Text>
      </Pressable>}
      <Pressable accessibilityRole="button" accessibilityLabel="Other putts" accessibilityState={{expanded:otherPutts}}
        onPress={()=>setOtherPutts(value=>!value)} disabled={locked} style={styles.smallAction}>
       <Text style={styles.navText}>{otherPutts?'Hide':Number(putts)>5?'Other · '+putts:'Other'}</Text>
      </Pressable>
     </View>
    </View>
    <View style={[styles.choices,{gap:4}]}>
     {Array.from({length:6},(_,putt)=>{
      const selected=putts!==''&&Number(putts)===putt;
      const unavailable=strokes!==''&&putt>Number(strokes);
      return <Pressable key={putt} accessibilityRole="button" accessibilityLabel={putt+(putt===1?' putt':' putts')}
        accessibilityState={{selected,disabled:locked||unavailable}} disabled={locked||unavailable}
        onPress={()=>{changed();setPutts(String(putt));setOtherPutts(false);}}
        style={[styles.puttChoice,selected&&styles.selected,unavailable&&styles.disabled]}>
       <Text style={[styles.puttNumber,selected&&styles.selectedText]}>{putt}</Text>
      </Pressable>;
     })}
    </View>
    {otherPutts&&<TextInput accessibilityLabel="Other number of putts" placeholder="0–10 putts"
      keyboardType="number-pad" maxLength={2} editable={!locked} value={putts}
      onChangeText={value=>{changed();setPutts(sanitizeScoreDraft(value));}} style={styles.input}/>}
    {hole.par!==3&&<>
     <Text accessibilityRole="header" style={styles.groupTitle}>Fairway</Text>
     <View style={styles.choices}>
      {fairways.map(option=>{
       const selected=fairway===option.value;
       return <Pressable key={option.value} accessibilityRole="button" accessibilityLabel={'Fairway '+option.label}
         accessibilityState={{selected,disabled:locked}} disabled={locked}
         onPress={()=>{changed();setFairway(option.value);}} style={[styles.fairwayChoice,selected&&styles.selected]}>
        <Text style={[styles.fairwayGlyph,selected&&styles.selectedText]}>{option.glyph}</Text>
        <Text style={[styles.choiceLabel,selected&&styles.selectedText]}>{option.label}</Text>
       </Pressable>;
      })}
     </View>
    </>}
    <View style={styles.details}>
     <Pressable accessibilityRole="button" accessibilityState={{ expanded: details }} onPress={() => setDetails(value => !value)} style={styles.detailsHeader}><Text style={styles.detailsTitle}>More scoring details</Text><Text style={styles.detailsTitle}>{details ? '⌃' : '⌄'}</Text></Pressable>
     {details ? <View style={styles.detailsBody}>
      {hasGir&&<Text style={{...styles.caption,flexBasis:'100%'}}>{isGreenInRegulation(draft)?'Green in regulation':'Green missed in regulation'}</Text>}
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
  <View style={styles.footer}><Button title={locked?'Saving…':'Save score'} disabled={locked} onPress={()=>void save()}/></View>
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
   <View style={styles.tableHeader}><Text accessibilityRole="header" style={styles.detailsTitle}>Hole-by-hole</Text></View>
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
    header: { paddingHorizontal: spacing.md, paddingBottom: spacing.sm, backgroundColor: paper, borderBottomWidth: 1, borderColor: '#E5DECC', gap: 3 },
    nav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 5, flexWrap: 'wrap' },
    navBack: { minHeight: minimumTouch, minWidth: 72, justifyContent: 'center' },
    navText: { ...typography.action, fontSize: 13, color: colors.teal },
    wordmark: { fontSize: 13, fontWeight: '800', letterSpacing: 1.6, color: colors.teal },
    eyebrow: { ...typography.caption, fontWeight: '700', color: colors.muted },
    title: { fontSize: 28, lineHeight: 34, fontFamily: displayFont, color: colors.forest, fontWeight: '700' },
    caption: { ...typography.caption, color: colors.muted },
    content: { paddingHorizontal: spacing.md, gap: 7 },
    labelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
    smallAction: { minHeight: minimumTouch, minWidth: minimumTouch, justifyContent: 'center', alignItems: 'flex-end' },
    groupTitle: { fontSize: 17, lineHeight: 23, color: colors.forest, fontWeight: '700' },
    choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
    scoreChoice: { flex: 1, minWidth: 59, minHeight: 59, paddingVertical: 4, paddingHorizontal: 2, backgroundColor: colors.surface, borderRadius: radii.control, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center', gap: 2 },
    selected: { backgroundColor: colors.forest, borderColor: colors.gold, borderWidth: 2 },
    selectedText: { color: colors.onDark },
    scoreGlyph: { minWidth: 28, minHeight: 28, paddingHorizontal: 3, alignItems: 'center', justifyContent: 'center' },
    underPar: { borderRadius: 99, borderWidth: 1, borderColor: '#9BAF9E' },
    overPar: { borderRadius: 6, borderWidth: 1, borderColor: '#C2A46A' },
    scoreNumber: { fontSize: 21, fontWeight: '800', color: colors.forest, fontVariant: ['tabular-nums'] },
    choiceLabel: { fontSize: 12, fontWeight: '700', color: colors.muted, textAlign: 'center' },
    puttChoice: { flex: 1, minWidth: minimumTouch, minHeight: minimumTouch, paddingHorizontal: 2, justifyContent: 'center', alignItems: 'center', borderRadius: 12, borderColor: colors.line, borderWidth: 1, backgroundColor: colors.surface },
    puttNumber: { fontSize: 18, fontWeight: '700', fontVariant: ['tabular-nums'], color: colors.forest },
    fairwayChoice: { flex: 1, minWidth: 54, minHeight: 52, padding: 3, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface, borderColor: colors.line, borderWidth: 1, borderRadius: radii.control, gap: 2 },
    fairwayGlyph: { fontSize: 21, fontWeight: '600', color: colors.teal },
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
