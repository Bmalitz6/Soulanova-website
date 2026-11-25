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
  onToggleVisibility: () => void;
  onOpenSoulFuel: () => void;
};

/** Compact dashboard card for Session 3 to mount separately from Health rings. */
export function TodaysNutritionSummary(props: TodaysNutritionSummaryProps) {
  if (!props.visible) return <TouchableOpacity accessibilityRole="button" onPress={props.onToggleVisibility} style={hiddenCard}><Text style={link}>Show Today&apos;s Nutrition</Text></TouchableOpacity>;
  const calories = props.caloriesLogged === null ? null : progressRatio(props.caloriesLogged, props.calorieGoal);
  const protein = props.proteinLogged === null ? null : progressRatio(props.proteinLogged, props.proteinGoal);
  return <View style={card}>
    <View style={row}><Text style={title}>Today&apos;s Nutrition</Text><TouchableOpacity accessibilityRole="button" accessibilityLabel="Hide Today’s Nutrition" onPress={props.onToggleVisibility}><Text style={hide}>Hide</Text></TouchableOpacity></View>
    <Text style={goal}>{props.selectedGoalLabel}</Text>
    <Progress label="Calories" logged={props.caloriesLogged} target={props.calorieGoal} ratio={calories} unit="kcal"/>
    <Progress label="Protein" logged={props.proteinLogged} target={props.proteinGoal} ratio={protein} unit="g"/>
    <TouchableOpacity accessibilityRole="button" onPress={props.onOpenSoulFuel} style={open}><Text style={link}>Open SoulFuel →</Text></TouchableOpacity>
  </View>;
}

function Progress({ label, logged, target, ratio, unit }: { label: string; logged: number | null; target: number | null; ratio: number | null; unit: string }) {
  return <View accessibilityLabel={`${label}: ${logged === null ? 'unavailable' : `${Math.round(logged)} ${unit}`}${target && target > 0 ? ` of ${Math.round(target)} ${unit}` : ' logged'}`} style={{ marginTop: 9 }}>
    <View style={row}><Text style={labelStyle}>{label}</Text><Text style={value}>{logged === null ? '—' : Math.round(logged).toLocaleString()} {unit}{target && target > 0 ? ` / ${Math.round(target).toLocaleString()} ${unit}` : ''}</Text></View>
    <View style={track}><View style={[fill, { width: `${Math.round((ratio ?? 0) * 100)}%` }]}/></View>
    {logged === null ? <Text style={hint}>Diary totals unavailable.</Text> : ratio === null && <Text style={hint}>Set a saved goal in SoulFuel to see progress.</Text>}
  </View>;
}

const card = { backgroundColor: '#123D32', borderColor: '#B78B43', borderWidth: 1, borderRadius: 16, padding: 14, marginVertical: 8 };
const hiddenCard = { backgroundColor: '#F7F8F5', borderColor: '#DCE9E1', borderWidth: 1, borderRadius: 12, padding: 10, marginVertical: 5, alignSelf: 'flex-start' as const };
const row = { flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'space-between' as const, gap: 8 };
const title = { color: '#FBF8EF', fontWeight: '800' as const, fontSize: 15 };
const goal = { color: '#E6CC92', fontSize: 11, marginTop: 2 };
const hide = { color: '#E6CC92', fontSize: 11, fontWeight: '700' as const, padding: 4 };
const labelStyle = { color: '#FBF8EF', fontSize: 11, fontWeight: '700' as const };
const value = { color: '#E6CC92', fontSize: 11, fontWeight: '800' as const };
const track = { height: 6, backgroundColor: '#41675A', borderRadius: 4, overflow: 'hidden' as const, marginTop: 4 };
const fill = { height: 6, backgroundColor: '#D6B76A', borderRadius: 4 };
const hint = { color: '#D8E5DD', fontSize: 10, marginTop: 3 };
const open = { alignSelf: 'flex-end' as const, paddingTop: 9, paddingHorizontal: 4 };
const link = { color: '#E6CC92', fontWeight: '800' as const, fontSize: 12 };
