import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
const fmt = (value: number) => Math.round(value).toLocaleString();

export type DashboardMeal = { meal: 'Breakfast' | 'Lunch' | 'Dinner' | 'Snack'; calories: number | null; itemCount: number; incompleteCount: number };
export type DashboardMacroRow = { label: string; value: number | null; goal?: number };

export function SoulFuelNutritionSummary({ dateLabel, isToday, calories, calorieCount, calorieGoal, caloriesRemaining, macros, waterFlOz, waterGoalFlOz, meals, incompleteCount, onPrevious, onNext, onMealPress, onGoalsPress }: {
  dateLabel: string; isToday: boolean; calories: number; calorieCount: number; calorieGoal?: number; caloriesRemaining: number | null;
  macros: readonly DashboardMacroRow[]; waterFlOz: number; waterGoalFlOz: number | null; meals: readonly DashboardMeal[]; incompleteCount: number;
  onPrevious: () => void; onNext: () => void; onMealPress: (meal: DashboardMeal['meal']) => void; onGoalsPress: () => void;
}) {
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const ratio = calorieGoal && calorieGoal > 0 ? Math.min(1, calories / calorieGoal) : 0;
  return <View style={styles.card}>
    <View style={styles.header}>
      <View><Text style={styles.eyebrow}>YOUR DAILY NUTRITION</Text><Text style={styles.title}>{isToday ? 'Today' : 'Daily summary'}</Text></View>
      <View style={styles.dateControls}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Previous day" onPress={onPrevious} style={styles.dateButton}><Text style={styles.chevron}>‹</Text></TouchableOpacity>
        <Text numberOfLines={1} style={styles.date}>{dateLabel}</Text>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Next day" onPress={onNext} disabled={isToday} style={[styles.dateButton, isToday && styles.disabled]}><Text style={[styles.chevron, isToday && styles.muted]}>›</Text></TouchableOpacity>
      </View>
    </View>
    <View style={styles.calorieRow}>
      <View style={styles.ring} accessibilityLabel={`Calories: ${calorieCount ? fmt(calories) : 'no reported total'}${calorieGoal ? ` of ${fmt(calorieGoal)} goal` : ''}`}>
        <Svg width={86} height={86} viewBox="0 0 86 86" accessibilityElementsHidden>
          <Circle cx="43" cy="43" r={radius} stroke="#E7E9DF" strokeWidth="8" fill="none" />
          <Circle cx="43" cy="43" r={radius} stroke="#123D32" strokeWidth="8" strokeDasharray={
            `${circumference} ${circumference}`
          } strokeDashoffset={circumference * (1 - ratio)} strokeLinecap="round" fill="none" rotation="-90" origin="43, 43" />
        </Svg>
        <View style={styles.ringCenter}><Text numberOfLines={1} adjustsFontSizeToFit style={styles.ringValue}>{calorieCount ? fmt(calories) : '—'}</Text><Text style={styles.ringUnit}>kcal</Text></View>
      </View>
      <View style={styles.calorieText}>
        <Text style={styles.remaining}>{calorieGoal === undefined ? 'Set a calorie goal' : caloriesRemaining !== null && caloriesRemaining >= 0 ? `${fmt(caloriesRemaining)} kcal left` : `${fmt(Math.abs(caloriesRemaining ?? 0))} kcal over`}</Text>
        <Text style={styles.caption}>{calorieGoal ? `of ${fmt(calorieGoal)} daily goal` : 'Calories from saved foods'}</Text>
        <TouchableOpacity accessibilityRole="button" onPress={onGoalsPress}><Text style={styles.goalLink}>Edit nutrition goals</Text></TouchableOpacity>
      </View>
    </View>
    <View style={styles.macros}>{macros.map(({ label, value, goal }) => {
      const progress = value === null || !goal || goal <= 0 ? 0 : Math.min(1, value / goal);
      return <View key={label} style={styles.macro} accessibilityLabel={`${label}: ${value === null ? 'no reported data' : `${fmt(value)} grams${goal ? ` of ${fmt(goal)} grams` : ''}`}`}>
        <View style={styles.macroHeading}><Text style={styles.macroLabel}>{label}</Text><Text style={styles.macroValue}>{value === null ? '—' : fmt(value)}{goal ? ` / ${fmt(goal)}` : ''} g</Text></View>
        <View style={styles.track}><View style={[styles.fill, { width: `${Math.round(progress * 100)}%` }]} /></View>
      </View>;
    })}</View>
    <View style={styles.waterRow}><Text style={styles.waterLabel}>Water</Text><Text style={styles.waterValue}>{waterFlOz.toLocaleString(undefined, { maximumFractionDigits: 1 })} fl oz{waterGoalFlOz !== null ? ` / ${waterGoalFlOz.toLocaleString(undefined, { maximumFractionDigits: 1 })}` : ''}</Text></View>
    <View style={styles.mealHeader}><Text style={styles.mealHeading}>Meals</Text><Text style={styles.mealHint}>Tap for details</Text></View>
    <View style={styles.meals}>{meals.map(item => <TouchableOpacity key={item.meal} accessibilityRole="button" accessibilityLabel={`Open ${item.meal === 'Snack' ? 'snacks' : item.meal.toLowerCase()} details${item.calories === null ? '' : `, ${fmt(item.calories)} calories`}`} onPress={() => onMealPress(item.meal)} style={styles.meal}>
      <Text style={styles.mealName}>{item.meal === 'Snack' ? 'Snacks' : item.meal}</Text><Text style={styles.mealCalories}>{item.calories === null ? '—' : `${fmt(item.calories)} kcal`}</Text><Text style={styles.mealMeta}>{item.itemCount ? `${item.itemCount} item${item.itemCount === 1 ? '' : 's'}` : 'Add food'}{item.incompleteCount ? ` · ${item.incompleteCount} incomplete` : ''}</Text>
    </TouchableOpacity>)}</View>
    {incompleteCount > 0 && <View accessibilityRole="alert" style={styles.warning}><Text style={styles.warningIcon}>ⓘ</Text><Text style={styles.warningText}>{incompleteCount} food {incompleteCount === 1 ? 'has' : 'entries have'} incomplete nutrition. Missing values are excluded from totals.</Text></View>}
  </View>;
}

const styles = {
  card: { backgroundColor: '#FFFEFB', borderRadius: 20, borderWidth: 1, borderColor: '#E5E5D9', padding: 15, marginBottom: 14 } as const,
  header: { flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'space-between' as const, gap: 8, marginBottom: 11 },
  eyebrow: { fontSize: 9, fontWeight: '900' as const, letterSpacing: 1.1, color: '#8A7450' },
  title: { fontSize: 21, fontWeight: '900' as const, color: '#123D32', marginTop: 2 },
  dateControls: { flexDirection: 'row' as const, alignItems: 'center' as const, maxWidth: '59%' as const, gap: 1 },
  dateButton: { width: 32, height: 38, alignItems: 'center' as const, justifyContent: 'center' as const },
  chevron: { fontSize: 30, lineHeight: 34, color: '#123D32' }, muted: { color: '#B8C4BB' }, disabled: { opacity: 0.65 },
  date: { fontSize: 11, fontWeight: '700' as const, color: '#53685F', textAlign: 'center' as const, maxWidth: 116 },
  calorieRow: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 14, paddingVertical: 7 },
  ring: { width: 86, height: 86, alignItems: 'center' as const, justifyContent: 'center' as const },
  ringCenter: { position: 'absolute' as const, alignItems: 'center' as const, justifyContent: 'center' as const, maxWidth: 62 },
  ringValue: { fontSize: 18, fontWeight: '900' as const, color: '#123D32' }, ringUnit: { fontSize: 9, color: '#78877E' },
  calorieText: { flex: 1, minWidth: 0 }, remaining: { fontSize: 20, fontWeight: '900' as const, color: '#123D32' },
  caption: { fontSize: 11, color: '#78877E', marginTop: 3 }, goalLink: { fontSize: 11, fontWeight: '800' as const, color: '#9B732C', marginTop: 8 },
  macros: { marginTop: 10, gap: 9 }, macro: { gap: 4 }, macroHeading: { flexDirection: 'row' as const, justifyContent: 'space-between' as const, gap: 6 },
  macroLabel: { color: '#53685F', fontSize: 11, fontWeight: '700' as const }, macroValue: { color: '#123D32', fontSize: 11, fontWeight: '800' as const },
  track: { height: 5, backgroundColor: '#E7E9DF', borderRadius: 4, overflow: 'hidden' as const }, fill: { height: 5, backgroundColor: '#52876E', borderRadius: 4 },
  waterRow: { flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'space-between' as const, paddingVertical: 11, marginTop: 8, borderTopWidth: 1, borderTopColor: '#ECEDE5' },
  waterLabel: { fontSize: 12, fontWeight: '800' as const, color: '#53685F' }, waterValue: { fontSize: 12, fontWeight: '800' as const, color: '#123D32' },
  mealHeader: { flexDirection: 'row' as const, alignItems: 'baseline' as const, justifyContent: 'space-between' as const, marginTop: 3, marginBottom: 7 },
  mealHeading: { fontSize: 14, fontWeight: '900' as const, color: '#123D32' }, mealHint: { fontSize: 10, color: '#849188' },
  meals: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: 7 },
  meal: { flexGrow: 1, flexBasis: '47%' as const, minWidth: 120, padding: 10, borderRadius: 12, backgroundColor: '#F5F6F0', borderWidth: 1, borderColor: '#E8E8DE' },
  mealName: { fontSize: 11, fontWeight: '800' as const, color: '#53685F' }, mealCalories: { fontSize: 14, fontWeight: '900' as const, color: '#123D32', marginTop: 3 }, mealMeta: { fontSize: 9, color: '#849188', marginTop: 2 },
  warning: { flexDirection: 'row' as const, alignItems: 'flex-start' as const, gap: 6, padding: 9, marginTop: 10, borderRadius: 10, backgroundColor: '#FBF5E7' },
  warningIcon: { color: '#8A6B2B', fontSize: 13 }, warningText: { flex: 1, color: '#735A28', fontSize: 10, lineHeight: 15 },
};
