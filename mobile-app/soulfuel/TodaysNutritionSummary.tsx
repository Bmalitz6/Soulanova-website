import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { progressRatio } from '../foodDiaryUiCore';

export type TodaysNutritionSummaryProps = {
  caloriesLogged: number | null;
  calorieGoal: number | null;
  proteinLogged: number | null;
  proteinGoal: number | null;
  selectedGoalLabel: string;
  visible: boolean;
  embedded?: boolean;
  dark?: boolean;
  message?: string;
  onToggleVisibility: () => void;
  onOpenSoulFuel: () => void;
};

/** Compact dashboard card for Session 3 to mount separately from Health rings. */
export function TodaysNutritionSummary(props: TodaysNutritionSummaryProps) {
  if (!props.visible) return <View style={props.embedded?(props.dark?embeddedHiddenDark:embeddedHidden):hiddenCard}>
    <View style={row}><Text style={props.embedded?(props.dark?hiddenLabelDark:hiddenLabel):link}>Today&apos;s Nutrition is hidden</Text><TouchableOpacity accessibilityRole="button" onPress={props.onToggleVisibility} style={showButton}><Text style={props.embedded?(props.dark?darkLink:embeddedLink):link}>Show</Text></TouchableOpacity></View>
    {!!props.message&&<Text accessibilityRole="alert" style={props.dark?embeddedHintDark:embeddedHint}>{props.message}</Text>}
    <TouchableOpacity accessibilityRole="button" onPress={props.onOpenSoulFuel} style={open}><Text style={props.embedded?(props.dark?darkLink:embeddedLink):link}>Open SoulFuel →</Text></TouchableOpacity>
  </View>;
  const calories = props.caloriesLogged === null ? null : progressRatio(props.caloriesLogged, props.calorieGoal);
  const protein = props.proteinLogged === null ? null : progressRatio(props.proteinLogged, props.proteinGoal);
  return <View style={props.embedded?(props.dark?embeddedCardDark:embeddedCard):card}>
    <View style={row}><Text style={props.embedded?(props.dark?embeddedTitleDark:embeddedTitle):title}>Today&apos;s Nutrition</Text><TouchableOpacity accessibilityRole="button" accessibilityLabel="Hide Today’s Nutrition" onPress={props.onToggleVisibility}><Text style={props.embedded?(props.dark?darkLink:embeddedLink):hide}>Hide</Text></TouchableOpacity></View>
    <Text style={props.embedded?(props.dark?embeddedGoalDark:embeddedGoal):goal}>{props.selectedGoalLabel}</Text>
    <Progress embedded={props.embedded} dark={props.dark} label="Calories" logged={props.caloriesLogged} target={props.calorieGoal} ratio={calories} unit="kcal"/>
    <Progress embedded={props.embedded} dark={props.dark} label="Protein" logged={props.proteinLogged} target={props.proteinGoal} ratio={protein} unit="g"/>
    {!!props.message&&<Text accessibilityRole="alert" style={props.dark?embeddedHintDark:embeddedHint}>{props.message}</Text>}
    <TouchableOpacity accessibilityRole="button" onPress={props.onOpenSoulFuel} style={open}><Text style={props.embedded?(props.dark?darkLink:embeddedLink):link}>Open SoulFuel →</Text></TouchableOpacity>
  </View>;
}

function Progress({ label, logged, target, ratio, unit, embedded=false, dark=false }: { label: string; logged: number | null; target: number | null; ratio: number | null; unit: string; embedded?:boolean; dark?:boolean }) {
  return <View accessibilityLabel={`${label}: ${logged === null ? 'unavailable' : `${Math.round(logged)} ${unit}`}${target && target > 0 ? ` of ${Math.round(target)} ${unit}` : ' logged'}`} style={{ marginTop: 9 }}>
    <View style={row}><Text style={embedded?(dark?embeddedLabelDark:embeddedLabel):labelStyle}>{label}</Text><Text style={embedded?(dark?embeddedValueDark:embeddedValue):value}>{logged === null ? '—' : Math.round(logged).toLocaleString()} {unit}{target && target > 0 ? ` / ${Math.round(target).toLocaleString()} ${unit}` : ''}</Text></View>
    <View style={embedded?(dark?embeddedTrackDark:embeddedTrack):track}><View style={[embedded?(dark?embeddedFillDark:embeddedFill):fill, { width: `${Math.round((ratio ?? 0) * 100)}%` }]}/></View>
    {logged === null ? <Text style={embedded?(dark?embeddedHintDark:embeddedHint):hint}>Diary totals unavailable.</Text> : ratio === null && <Text style={embedded?(dark?embeddedHintDark:embeddedHint):hint}>Set a saved goal in SoulFuel to see progress.</Text>}
  </View>;
}

const card = { backgroundColor: '#123D32', borderColor: '#B78B43', borderWidth: 1, borderRadius: 16, padding: 14, marginVertical: 8 };
const embeddedCard = { borderTopWidth: 1, borderTopColor: '#DDE8E1', marginTop: 10, paddingTop: 10 };
const embeddedCardDark = { borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.24)', marginTop: 9, paddingTop: 9 };
const hiddenCard = { backgroundColor: '#F7F8F5', borderColor: '#DCE9E1', borderWidth: 1, borderRadius: 12, padding: 10, marginVertical: 5, alignSelf: 'flex-start' as const };
const embeddedHidden = { borderTopWidth: 1, borderTopColor: '#DDE8E1', marginTop: 10, paddingTop: 9 };
const embeddedHiddenDark = { borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.24)', marginTop: 9, paddingTop: 9 };
const row = { flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'space-between' as const, gap: 8 };
const title = { color: '#FBF8EF', fontWeight: '800' as const, fontSize: 15 };
const embeddedTitle = { color: '#173238', fontWeight: '800' as const, fontSize: 14 };
const embeddedTitleDark = { color: '#FBF8EF', fontWeight: '800' as const, fontSize: 14 };
const goal = { color: '#E6CC92', fontSize: 11, marginTop: 2 };
const embeddedGoal = { color: '#85651F', fontSize: 10, fontWeight: '700' as const, marginTop: 2 };
const embeddedGoalDark = { color: '#E6CC92', fontSize: 10, fontWeight: '700' as const, marginTop: 2 };
const hide = { color: '#E6CC92', fontSize: 11, fontWeight: '700' as const, padding: 4 };
const hiddenLabel = { color: '#51685D', fontSize: 12, fontWeight: '700' as const };
const showButton = { minHeight: 36, justifyContent: 'center' as const, paddingHorizontal: 8 };
const labelStyle = { color: '#FBF8EF', fontSize: 11, fontWeight: '700' as const };
const embeddedLabel = { color: '#344E43', fontSize: 11, fontWeight: '700' as const };
const embeddedLabelDark = { color: '#FBF8EF', fontSize: 11, fontWeight: '700' as const };
const value = { color: '#E6CC92', fontSize: 11, fontWeight: '800' as const };
const embeddedValue = { color: '#173238', fontSize: 11, fontWeight: '800' as const };
const embeddedValueDark = { color: '#E6CC92', fontSize: 11, fontWeight: '800' as const };
const track = { height: 6, backgroundColor: '#41675A', borderRadius: 4, overflow: 'hidden' as const, marginTop: 4 };
const fill = { height: 6, backgroundColor: '#D6B76A', borderRadius: 4 };
const hint = { color: '#D8E5DD', fontSize: 10, marginTop: 3 };
const embeddedHint = { color: '#64776D', fontSize: 10, marginTop: 3 };
const embeddedHintDark = { color: '#D8E5DD', fontSize: 10, marginTop: 3 };
const embeddedTrack = { height: 5, backgroundColor: '#E8EFE9', borderRadius: 4, overflow: 'hidden' as const, marginTop: 4 };
const embeddedFill = { height: 5, backgroundColor: '#B78B43', borderRadius: 4 };
const embeddedTrackDark = { height: 5, backgroundColor: 'rgba(255,255,255,0.18)', borderRadius: 4, overflow: 'hidden' as const, marginTop: 4 };
const embeddedFillDark = { height: 5, backgroundColor: '#D6B76A', borderRadius: 4 };
const open = { alignSelf: 'flex-end' as const, paddingTop: 9, paddingHorizontal: 4 };
const link = { color: '#E6CC92', fontWeight: '800' as const, fontSize: 12 };
const embeddedLink = { color: '#086B63', fontWeight: '800' as const, fontSize: 12 };
const darkLink = { color: '#E6CC92', fontWeight: '800' as const, fontSize: 12 };
const hiddenLabelDark = { color: '#FBF8EF', fontSize: 12, fontWeight: '700' as const };
