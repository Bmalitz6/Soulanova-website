import React, { useMemo, useState } from 'react';
import { Text, TextInput, TouchableOpacity, View } from 'react-native';
import {
  calculatePersonalizedMacroGoals,
  type ActivityLevel,
  type EstimationSex,
  type MacroTargets,
  type NutritionGoal,
  type PersonalizedGoalProfile,
  normalizeImperialMeasurements,
  normalizeMetricMeasurements,
} from './personalizedMacroGoals';

type Props = {
  memberReady: boolean;
  initialProfile: PersonalizedGoalProfile | null;
  hasSavedGoals: boolean;
  styles: Record<string, any>;
  onApply: (profile: PersonalizedGoalProfile, targets: MacroTargets) => void;
};

const toNumber = (value: string): number | null => value.trim() === '' ? null : Number(value);
const roundTo = (value: number, digits = 1) => Number(value.toFixed(digits));
const chipChoices = <T extends string>(
  choices: readonly { value: T; label: string }[],
  selected: T,
  onSelect: (value: T) => void,
  styles: Record<string, any>,
  accessibilityLabel: string,
) => <View accessibilityLabel={accessibilityLabel} style={styles.mealRow}>
  {choices.map(choice => <TouchableOpacity key={choice.value} accessibilityRole="button" accessibilityState={{ selected: selected === choice.value }} onPress={() => onSelect(choice.value)} style={[styles.chip, selected === choice.value && styles.chipActive]}>
    <Text style={[styles.chipText, selected === choice.value && styles.chipTextActive]}>{choice.label}</Text>
  </TouchableOpacity>)}
</View>;

function profileFromDraft(draft: {
  age: string; heightCm: string; heightFeet: string; heightInches: string; weightKg: string; targetWeightKg: string; customCalories: string;
  estimationSex: EstimationSex; activityLevel: ActivityLevel; goal: NutritionGoal; deficit: string; unitSystem: 'imperial' | 'metric'; needsGuidance: boolean;
}): PersonalizedGoalProfile | null {
  const ageYears = toNumber(draft.age);
  let measurements: ReturnType<typeof normalizeImperialMeasurements> | ReturnType<typeof normalizeMetricMeasurements> = null;
  if (draft.unitSystem === 'imperial') {
    const feet = toNumber(draft.heightFeet);
    const inches = toNumber(draft.heightInches || '0');
    const pounds = toNumber(draft.weightKg);
    const targetPounds = toNumber(draft.targetWeightKg);
    if (feet === null || inches === null || pounds === null || (draft.targetWeightKg.trim() !== '' && (targetPounds === null || !Number.isFinite(targetPounds)))) return null;
    measurements = normalizeImperialMeasurements({ heightFeet: feet, heightInches: inches, weightLb: pounds, targetWeightLb: targetPounds });
  } else {
    const heightCm = toNumber(draft.heightCm), weightKg = toNumber(draft.weightKg), targetWeightKg = toNumber(draft.targetWeightKg);
    if (heightCm === null || weightKg === null || (draft.targetWeightKg.trim() !== '' && (targetWeightKg === null || !Number.isFinite(targetWeightKg)))) return null;
    measurements = normalizeMetricMeasurements({ heightCm, weightKg, targetWeightKg });
  }
  if (ageYears === null || !Number.isFinite(ageYears) || !measurements) return null;
  const profile: PersonalizedGoalProfile = {
    unitSystem: draft.unitSystem,
    ageYears,
    estimationSex: draft.estimationSex,
    heightCm: measurements.heightCm,
    weightKg: measurements.weightKg,
    activityLevel: draft.activityLevel,
    goal: draft.goal,
    lossDeficitPercent: Number(draft.deficit || 10),
    requiresProfessionalGuidance: draft.needsGuidance,
  };
  if ('targetWeightKg' in measurements) profile.targetWeightKg = measurements.targetWeightKg;
  if (draft.goal === 'custom') profile.customCaloriesKcal = Number(draft.customCalories);
  return profile;
}

function initialDraft(profile: PersonalizedGoalProfile | null) {
  const unitSystem = profile?.unitSystem || 'imperial';
  const heightFeet = profile ? Math.floor(profile.heightCm / 2.54 / 12) : 5;
  const heightInches = profile ? roundTo(profile.heightCm / 2.54 - heightFeet * 12, 1) : 6;
  return {
    age: profile ? String(profile.ageYears) : '',
    heightCm: unitSystem === 'metric' ? (profile ? String(roundTo(profile.heightCm, 1)) : '') : '',
    heightFeet: unitSystem === 'imperial' ? String(heightFeet) : '',
    heightInches: unitSystem === 'imperial' ? String(heightInches) : '',
    weightKg: unitSystem === 'metric' ? (profile ? String(roundTo(profile.weightKg, 1)) : '') : (profile ? String(roundTo(profile.weightKg * 2.2046226218, 1)) : ''),
    targetWeightKg: profile?.targetWeightKg == null ? '' : unitSystem === 'metric' ? String(roundTo(profile.targetWeightKg, 1)) : String(roundTo(profile.targetWeightKg * 2.2046226218, 1)),
    customCalories: profile?.customCaloriesKcal == null ? '' : String(profile.customCaloriesKcal),
    estimationSex: profile?.estimationSex || 'not_provided' as EstimationSex,
    activityLevel: profile?.activityLevel || 'light' as ActivityLevel,
    goal: profile?.goal || 'maintain' as NutritionGoal,
    deficit: String(profile?.lossDeficitPercent ?? 10),
    unitSystem,
    needsGuidance: Boolean(profile?.requiresProfessionalGuidance),
  };
}

export function PersonalizedGoalsPlanner({ memberReady, initialProfile, hasSavedGoals, styles, onApply }: Props) {
  const [draft, setDraft] = useState(() => initialDraft(initialProfile));
  const [showWhy, setShowWhy] = useState(false);
  const [result, setResult] = useState(() => initialProfile ? calculatePersonalizedMacroGoals(initialProfile) : null);
  const profile = useMemo(() => profileFromDraft(draft), [draft]);
  const current = result?.status === 'ready' ? result : null;
  const set = <K extends keyof typeof draft>(key: K, value: (typeof draft)[K]) => { setDraft(old => ({ ...old, [key]: value })); setResult(null); };
  const changeUnitSystem = (next: 'imperial' | 'metric') => {
    if (next === draft.unitSystem) return;
    if (next === 'metric') {
      const feet = toNumber(draft.heightFeet);
      const inches = toNumber(draft.heightInches || '0');
      const pounds = toNumber(draft.weightKg);
      const targetPounds = toNumber(draft.targetWeightKg);
      setDraft(old => ({ ...old, unitSystem: next, heightCm: feet === null ? '' : String(roundTo((feet * 12 + (inches ?? 0)) * 2.54, 1)), heightFeet: '', heightInches: '', weightKg: pounds === null ? '' : String(roundTo(pounds / 2.2046226218, 1)), targetWeightKg: targetPounds === null ? '' : String(roundTo(targetPounds / 2.2046226218, 1)) })); setResult(null);
      return;
    }
    const cm = toNumber(draft.heightCm);
    const inchesTotal = cm === null ? null : cm / 2.54;
    let feet = inchesTotal === null ? null : Math.floor(inchesTotal / 12);
    let inches = inchesTotal === null ? null : roundTo(inchesTotal - (feet as number) * 12, 1);
    if (inches !== null && inches >= 12) { feet = (feet as number) + 1; inches = 0; }
    const kg = toNumber(draft.weightKg);
    const targetKg = toNumber(draft.targetWeightKg);
    setDraft(old => ({ ...old, unitSystem: next, heightCm: '', heightFeet: feet === null ? '' : String(feet), heightInches: inches === null ? '' : String(inches), weightKg: kg === null ? '' : String(roundTo(kg * 2.2046226218, 1)), targetWeightKg: targetKg === null ? '' : String(roundTo(targetKg * 2.2046226218, 1)) })); setResult(null);
  };
  const calculate = () => {
    const age = toNumber(draft.age);
    if (draft.needsGuidance || (age !== null && (age < 19 || age > 78))) {
      setResult({ status: 'needs_guidance', message: draft.needsGuidance ? 'Because you selected a pregnancy, breastfeeding, eating-disorder or medical nutrition concern, SoulFuel will not generate automated targets. Use manual goals with individualized professional guidance.' : 'Automated estimates are limited to adults ages 19–78. Use manual goals or seek individualized professional guidance.' });
      return;
    }
    if (!profile) {
      setResult({ status: 'invalid', message: 'Enter age, height and current weight to calculate personalized estimates.' });
      return;
    }
    setResult(calculatePersonalizedMacroGoals(profile));
  };
  const apply = () => {
    if (!profile || !current || !memberReady) return;
    onApply(profile, current.targets);
  };
  const calorieShare = current ? [current.targets.protein * 4, current.targets.carbs * 4, current.targets.fat * 9] : [];
  const total = calorieShare.reduce((sum, value) => sum + value, 0) || 1;

  return <View style={styles.card}>
    <Text style={styles.heading}>Personalized starting estimates</Text>
    <Text style={styles.sub}>Based on adult profile inputs. These are estimates for general wellness, not prescribed medical nutrition targets.</Text>

    <Text style={styles.label}>Age</Text>
    <TextInput accessibilityLabel="Age in years" keyboardType="number-pad" style={styles.input} placeholder="e.g. 35" value={draft.age} onChangeText={value => set('age', value)}/>
    <Text style={styles.label}>Measurement units</Text>
    {chipChoices([{ value: 'imperial' as const, label: 'Feet/inches · pounds' }, { value: 'metric' as const, label: 'Centimeters · kilograms' }], draft.unitSystem, changeUnitSystem, styles, 'Measurement units')}
    {draft.unitSystem === 'imperial' ? <>
      <Text style={styles.label}>Height</Text>
      <View style={styles.actionRow}><View style={{ flex: 1 }}><Text style={styles.sub}>Feet</Text><TextInput accessibilityLabel="Height in feet" keyboardType="number-pad" style={styles.input} placeholder="5" value={draft.heightFeet} onChangeText={value => set('heightFeet', value)}/></View><View style={{ flex: 1 }}><Text style={styles.sub}>Inches</Text><TextInput accessibilityLabel="Height in inches" keyboardType="decimal-pad" style={styles.input} placeholder="6" value={draft.heightInches} onChangeText={value => set('heightInches', value)}/></View></View>
      <Text style={styles.label}>Current weight · pounds</Text>
      <TextInput accessibilityLabel="Current weight in pounds" keyboardType="decimal-pad" style={styles.input} placeholder="e.g. 160" value={draft.weightKg} onChangeText={value => set('weightKg', value)}/>
      <Text style={styles.label}>Optional target weight · pounds</Text>
      <TextInput accessibilityLabel="Optional target weight in pounds" keyboardType="decimal-pad" style={styles.input} placeholder="Optional" value={draft.targetWeightKg} onChangeText={value => set('targetWeightKg', value)}/>
    </> : <>
      <Text style={styles.label}>Height · centimeters</Text>
      <TextInput accessibilityLabel="Height in centimeters" keyboardType="decimal-pad" style={styles.input} placeholder="e.g. 168" value={draft.heightCm} onChangeText={value => set('heightCm', value)}/>
      <Text style={styles.label}>Current weight · kilograms</Text>
      <TextInput accessibilityLabel="Current weight in kilograms" keyboardType="decimal-pad" style={styles.input} placeholder="e.g. 72" value={draft.weightKg} onChangeText={value => set('weightKg', value)}/>
      <Text style={styles.label}>Optional target weight · kilograms</Text>
      <TextInput accessibilityLabel="Optional target weight in kilograms" keyboardType="decimal-pad" style={styles.input} placeholder="Optional" value={draft.targetWeightKg} onChangeText={value => set('targetWeightKg', value)}/>
    </>}

    <Text style={styles.label}>Sex-based equation input</Text>
    <Text style={styles.sub}>Mifflin–St Jeor has separate constants for male and female study categories. This is a metabolic-estimation input, not a statement about gender identity. If you prefer not to provide it, SoulFuel shows a range and uses its midpoint.</Text>
    {chipChoices([{ value: 'not_provided' as const, label: 'Not provided · show range' }, { value: 'female_equation' as const, label: 'Female equation' }, { value: 'male_equation' as const, label: 'Male equation' }], draft.estimationSex, value => set('estimationSex', value), styles, 'Metabolic equation category')}

    <Text style={styles.label}>Typical activity</Text>
    {chipChoices([{ value: 'sedentary' as const, label: 'Mostly sitting' }, { value: 'light' as const, label: 'Light activity' }, { value: 'moderate' as const, label: 'Moderate activity' }, { value: 'high' as const, label: 'High activity' }], draft.activityLevel, value => set('activityLevel', value), styles, 'Activity level')}
    <Text style={styles.note}>Activity multipliers are approximate starting assumptions. Choose your usual week, not a single unusually active day.</Text>

    <Text style={styles.label}>Goal</Text>
    {chipChoices([{ value: 'lose_weight' as const, label: 'Lose weight' }, { value: 'maintain' as const, label: 'Maintain' }, { value: 'build_muscle' as const, label: 'Build muscle' }, { value: 'custom' as const, label: 'Custom calories' }], draft.goal, value => set('goal', value), styles, 'Nutrition goal')}
    {draft.goal === 'lose_weight' && <><Text style={styles.label}>Calorie deficit · adjustable</Text>{chipChoices([{ value: '5' as const, label: '5%' }, { value: '10' as const, label: '10%' }, { value: '15' as const, label: '15%' }, { value: '20' as const, label: '20%' }], draft.deficit, value => set('deficit', value), styles, 'Weight loss adjustment') }<Text style={styles.note}>The estimate is capped at a 500 kcal/day deficit. SoulFuel also stops automated recommendations below its 1,200 kcal app guardrail; this is not a clinical safety guarantee.</Text></>}
    {draft.goal === 'custom' && <><Text style={styles.label}>Your chosen calorie target · kcal/day</Text><TextInput accessibilityLabel="Custom calorie target" keyboardType="number-pad" style={styles.input} placeholder="Enter your target" value={draft.customCalories} onChangeText={value => set('customCalories', value)}/></>}

    <TouchableOpacity accessibilityRole="checkbox" accessibilityState={{ checked: draft.needsGuidance }} onPress={() => { set('needsGuidance', !draft.needsGuidance); setResult({ status: 'needs_guidance', message: 'Automated targets are paused. Use manual goals with individualized professional guidance.' }); }} style={styles.tile}>
      <Text style={styles.tileTitle}>{draft.needsGuidance ? '☑' : '☐'} I need individualized nutrition guidance</Text>
      <Text style={styles.sub}>Includes pregnancy or breastfeeding, eating-disorder concerns, a medical condition, medication-related nutrition needs, or another clinician-directed diet.</Text>
    </TouchableOpacity>
    <Text style={styles.note}>Automated estimates are limited to adult ages 19–78. For other circumstances, use manual targets and seek individualized guidance.</Text>
    <TouchableOpacity accessibilityRole="button" style={styles.button} onPress={calculate}><Text style={styles.buttonText}>Calculate my estimates</Text></TouchableOpacity>
    {result && result.status !== 'ready' && <Text accessibilityRole="alert" style={styles.error}>{result.message}</Text>}

    {current && <View style={styles.fixtureCard}>
      <Text style={styles.fixtureBadge}>ESTIMATES · {current.methodologyVersion}</Text>
      <Text style={styles.heading}>{current.targets.calories.toLocaleString()} kcal/day</Text>
      <Text style={styles.sub}>Estimated maintenance: {current.maintenanceCaloriesKcal.toLocaleString()} kcal/day{current.maintenanceRangeKcal ? ` · equation range ${current.maintenanceRangeKcal[0].toLocaleString()}–${current.maintenanceRangeKcal[1].toLocaleString()}` : ''}</Text>
      <Text style={styles.note}>{current.calorieAdjustmentDescription}</Text>
      <View accessible accessibilityLabel={`Macro split: ${current.targets.protein} grams protein, ${current.targets.carbs} grams carbohydrates, ${current.targets.fat} grams fat`} style={{ height: 16, borderRadius: 9, overflow: 'hidden', flexDirection: 'row', marginTop: 15, backgroundColor: '#E7EDE8' }}>
        <View style={{ width: `${calorieShare[0] / total * 100}%`, backgroundColor: '#B78B43' }}/><View style={{ width: `${calorieShare[1] / total * 100}%`, backgroundColor: '#26745F' }}/><View style={{ width: `${calorieShare[2] / total * 100}%`, backgroundColor: '#84A89A' }}/>
      </View>
      <View style={styles.metrics}>
        <View style={styles.metric}><Text style={styles.metricNum}>{current.targets.protein} g</Text><Text style={styles.sub}>Protein</Text></View>
        <View style={styles.metric}><Text style={styles.metricNum}>{current.targets.carbs} g</Text><Text style={styles.sub}>Carbs</Text></View>
        <View style={styles.metric}><Text style={styles.metricNum}>{current.targets.fat} g</Text><Text style={styles.sub}>Fat</Text></View>
      </View>
      <Text style={styles.sub}>Fiber: {current.targets.fiber} g/day · separate from macro calories</Text>
      <Text style={styles.note}>Rounded macro total: {current.macroCaloriesKcal.toLocaleString()} kcal ({current.calorieRoundingDifferenceKcal > 0 ? '+' : ''}{current.calorieRoundingDifferenceKcal} kcal from target). Normal rounding is allowed.</Text>
      <TouchableOpacity accessibilityRole="button" accessibilityState={{ expanded: showWhy }} style={styles.secondaryButton} onPress={() => setShowWhy(value => !value)}><Text style={styles.secondaryButtonText}>{showWhy ? 'Hide calculation details' : 'Why these numbers?'}</Text></TouchableOpacity>
      {showWhy && <View>{current.notes.map((note, index) => <Text key={`${index}:${note}`} style={styles.bodyText}>• {note}</Text>)}<Text style={styles.bodyText}>REE uses Mifflin–St Jeor: 10 × kg + 6.25 × cm − 5 × age, then +5 or −161 by the selected equation. Estimated maintenance is REE × {current.activityMultiplier} for your selected activity level. Protein uses {current.proteinBasis}; remaining macro energy is divided 55% carbohydrate / 45% fat and converted with 4/4/9 kcal per gram. Fiber is rounded from 14 g per 1,000 kcal.</Text><Text style={styles.attribution}>Equation source: Mifflin MD et al., American Journal of Clinical Nutrition 1990;51(2):241–247 (PMID 2305711). The activity factors, macro distribution and weight-change adjustments are Soulanova estimates, not official clinical targets.</Text><Text style={styles.attribution}>Protein context: Morton RW et al., British Journal of Sports Medicine 2018 (PMID 28698222). The 1.6 g/kg setting is a selected general resistance-training estimate and is not a personal medical prescription.</Text><Text style={styles.attribution}>Fiber context: 14 g per 1,000 kcal is a general nutrition guidance density; individual needs can differ.</Text></View>}
      <Text style={styles.note}>For general wellness only. These estimates are not a diagnosis or medical nutrition prescription. Consider professional guidance for pregnancy, breastfeeding, chronic conditions, medication-related needs, eating-disorder history, or other individualized dietary needs.</Text>
      <TouchableOpacity accessibilityRole="button" disabled={!memberReady} style={[styles.button, !memberReady && styles.disabled]} onPress={apply}><Text style={styles.buttonText}>{hasSavedGoals ? 'Review and replace current goals' : 'Use these daily goals'}</Text></TouchableOpacity>
      {!memberReady && <Text style={styles.note}>Sign in and wait for this member’s private settings to load before saving.</Text>}
    </View>}
  </View>;
}
