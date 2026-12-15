import React, { useMemo, useState } from 'react';
import { Keyboard, Text, TextInput, TouchableOpacity, View } from 'react-native';
import {
  calculateCalorieBasedGoals,
  calculatePersonalizedMacroGoals,
  type ActivityLevel,
  type EstimationSex,
  type MacroTargets,
  type NutritionGoal,
  type PersonalizedGoalProfile,
  normalizeImperialMeasurements,
  normalizeMetricMeasurements,
} from './personalizedMacroGoals';
import { macroEnergyDifference, prefillGoalDraft, validateMemberGoalValues } from '../foodDiaryUiCore';

type SavedTargets = Partial<MacroTargets> & { water?: number };
type GoalDraft = Record<EditableGoal, string> & { water: string };
type Props = {
  memberReady: boolean;
  initialProfile: PersonalizedGoalProfile | null;
  savedGoals: SavedTargets;
  styles: Record<string, any>;
  onApply: (profile: PersonalizedGoalProfile, targets: MacroTargets) => void;
  onSaveCustom: (targets: SavedTargets, profile: PersonalizedGoalProfile | null) => Promise<boolean>;
  onClear: () => void;
};
type EditableGoal = 'calories' | 'protein' | 'carbs' | 'fat' | 'fiber';
// The FDA Nutrition Facts label uses 2,000 kcal/day as a general reference.
const DEFAULT_CALORIE_GOAL_KCAL = 2000;
const calorieBasedNutrients = ['protein', 'carbs', 'fat', 'fiber'] as const;
const editableGoals: readonly EditableGoal[] = ['calories', ...calorieBasedNutrients];
const labels: Record<EditableGoal, string> = { calories: 'Calories · kcal/day', protein: 'Protein · g/day', carbs: 'Carbohydrates · g/day', fat: 'Fat · g/day', fiber: 'Fiber · g/day' };
const toNumber = (value: string): number | null => value.trim() === '' ? null : Number(value);
const roundTo = (value: number, digits = 1) => Number(value.toFixed(digits));
const targetDraft = (source: SavedTargets): GoalDraft => ({ ...prefillGoalDraft(source), water: source.water == null ? '' : String(source.water) });
const chips = <T extends string>(choices: readonly { value: T; label: string }[], selected: T, onSelect: (value: T) => void, styles: Record<string, any>, label: string) => <View accessibilityLabel={label} style={styles.mealRow}>{choices.map(choice => <TouchableOpacity key={choice.value} accessibilityRole="button" accessibilityState={{ selected: selected === choice.value }} onPress={() => onSelect(choice.value)} style={[styles.chip, selected === choice.value && styles.chipActive]}><Text style={[styles.chipText, selected === choice.value && styles.chipTextActive]}>{choice.label}</Text></TouchableOpacity>)}</View>;

function profileFromDraft(draft: { age: string; heightCm: string; heightFeet: string; heightInches: string; weight: string; targetWeight: string; customCalories: string; estimationSex: EstimationSex; activityLevel: ActivityLevel; goal: NutritionGoal; deficit: string; unitSystem: 'imperial' | 'metric'; needsGuidance: boolean }): PersonalizedGoalProfile | null {
  const ageYears = toNumber(draft.age);
  let measurements: ReturnType<typeof normalizeImperialMeasurements> | ReturnType<typeof normalizeMetricMeasurements> = null;
  if (draft.unitSystem === 'imperial') {
    const feet = toNumber(draft.heightFeet), inches = toNumber(draft.heightInches || '0'), pounds = toNumber(draft.weight), targetPounds = toNumber(draft.targetWeight);
    if (feet === null || inches === null || pounds === null || (draft.targetWeight.trim() !== '' && targetPounds === null)) return null;
    measurements = normalizeImperialMeasurements({ heightFeet: feet, heightInches: inches, weightLb: pounds, targetWeightLb: targetPounds });
  } else {
    const heightCm = toNumber(draft.heightCm), weightKg = toNumber(draft.weight), targetWeightKg = toNumber(draft.targetWeight);
    if (heightCm === null || weightKg === null || (draft.targetWeight.trim() !== '' && targetWeightKg === null)) return null;
    measurements = normalizeMetricMeasurements({ heightCm, weightKg, targetWeightKg });
  }
  if (ageYears === null || !Number.isFinite(ageYears) || !measurements) return null;
  const profile: PersonalizedGoalProfile = { unitSystem: draft.unitSystem, ageYears, estimationSex: draft.estimationSex, heightCm: measurements.heightCm, weightKg: measurements.weightKg, activityLevel: draft.activityLevel, goal: draft.goal, lossDeficitPercent: Number(draft.deficit || 10), requiresProfessionalGuidance: draft.needsGuidance };
  if ('targetWeightKg' in measurements) profile.targetWeightKg = measurements.targetWeightKg;
  if (draft.goal === 'custom') profile.customCaloriesKcal = Number(draft.customCalories);
  return profile;
}

function initialDraft(profile: PersonalizedGoalProfile | null) {
  const unitSystem = profile?.unitSystem || 'imperial';
  const heightFeet = profile ? Math.floor(profile.heightCm / 2.54 / 12) : 5;
  return {
    age: profile ? String(profile.ageYears) : '', heightCm: unitSystem === 'metric' && profile ? String(roundTo(profile.heightCm, 1)) : '',
    heightFeet: unitSystem === 'imperial' ? String(heightFeet) : '', heightInches: unitSystem === 'imperial' && profile ? String(roundTo(profile.heightCm / 2.54 - heightFeet * 12, 1)) : '',
    weight: profile ? String(roundTo(unitSystem === 'metric' ? profile.weightKg : profile.weightKg * 2.2046226218, 1)) : '',
    targetWeight: profile?.targetWeightKg == null ? '' : String(roundTo(unitSystem === 'metric' ? profile.targetWeightKg : profile.targetWeightKg * 2.2046226218, 1)),
    customCalories: profile?.customCaloriesKcal == null ? '' : String(profile.customCaloriesKcal), estimationSex: profile?.estimationSex || 'not_provided' as EstimationSex,
    activityLevel: profile?.activityLevel || 'light' as ActivityLevel, goal: profile?.goal || 'maintain' as NutritionGoal,
    deficit: String(profile?.lossDeficitPercent ?? 10), unitSystem, needsGuidance: Boolean(profile?.requiresProfessionalGuidance),
  };
}

export function PersonalizedGoalsPlanner({ memberReady, initialProfile, savedGoals, styles, onApply, onSaveCustom, onClear }: Props) {
  const [draft, setDraft] = useState(() => initialDraft(initialProfile));
  const [showWhy, setShowWhy] = useState(false);
  const [showProfile, setShowProfile] = useState(!initialProfile);
  const [showAssumptions, setShowAssumptions] = useState(false);
  const [showHealth, setShowHealth] = useState(false);
  const [editing, setEditing] = useState(true);
  const [result, setResult] = useState(() => initialProfile ? calculatePersonalizedMacroGoals(initialProfile) : null);
  const ageForDefaults = toNumber(draft.age);
  const allowCalorieDefaults = !draft.needsGuidance && (ageForDefaults === null || (ageForDefaults >= 19 && ageForDefaults <= 78));
  const prepareGoalDraft = (source: SavedTargets): GoalDraft => {
    const defaults = allowCalorieDefaults ? calculateCalorieBasedGoals(source.calories ?? DEFAULT_CALORIE_GOAL_KCAL) : null;
    const prepared = targetDraft(source);
    if (defaults) {
      if (prepared.calories === '') prepared.calories = String(defaults.calories);
      for (const key of calorieBasedNutrients) {
        if (prepared[key] === '') prepared[key] = String(defaults[key]);
      }
    }
    return prepared;
  };
  const [goalDraft, setGoalDraft] = useState<GoalDraft>(() => prepareGoalDraft(savedGoals));
  const [manualNutrientEdits, setManualNutrientEdits] = useState<ReadonlySet<EditableGoal>>(() => new Set());
  const [goalDraftTouched, setGoalDraftTouched] = useState(false);
  const [recommendationDraftAvailable, setRecommendationDraftAvailable] = useState(false);
  const profile = useMemo(() => profileFromDraft(draft), [draft]);
  const current = result?.status === 'ready' ? result : null;
  const savedPresent = editableGoals.some(key => savedGoals[key] !== undefined);
  const set = <K extends keyof typeof draft>(key: K, value: (typeof draft)[K]) => { setDraft(old => ({ ...old, [key]: value })); setResult(null); };
  const changeUnitSystem = (next: 'imperial' | 'metric') => {
    if (next === draft.unitSystem) return;
    if (next === 'metric') {
      const feet = toNumber(draft.heightFeet), inches = toNumber(draft.heightInches || '0'), pounds = toNumber(draft.weight), target = toNumber(draft.targetWeight);
      setDraft(old => ({ ...old, unitSystem: next, heightCm: feet === null ? '' : String(roundTo((feet * 12 + (inches ?? 0)) * 2.54, 1)), heightFeet: '', heightInches: '', weight: pounds === null ? '' : String(roundTo(pounds / 2.2046226218, 1)), targetWeight: target === null ? '' : String(roundTo(target / 2.2046226218, 1)) })); setResult(null); return;
    }
    const cm = toNumber(draft.heightCm), total = cm === null ? null : cm / 2.54;
    let feet = total === null ? null : Math.floor(total / 12), inches = total === null ? null : roundTo(total - (feet as number) * 12, 1);
    if (inches !== null && inches >= 12) { feet = (feet as number) + 1; inches = 0; }
    const kg = toNumber(draft.weight), target = toNumber(draft.targetWeight);
    setDraft(old => ({ ...old, unitSystem: next, heightCm: '', heightFeet: feet === null ? '' : String(feet), heightInches: inches === null ? '' : String(inches), weight: kg === null ? '' : String(roundTo(kg * 2.2046226218, 1)), targetWeight: target === null ? '' : String(roundTo(target * 2.2046226218, 1)) })); setResult(null);
  };
  const calculate = () => {
    const age = toNumber(draft.age);
    if (draft.needsGuidance || (age !== null && (age < 19 || age > 78))) { setResult({ status: 'needs_guidance', message: draft.needsGuidance ? 'Automated targets are paused for the health considerations you selected. Manual goals remain available; consider individualized professional guidance.' : 'Automated estimates are limited to adults ages 19–78. Manual goals remain available.' }); return; }
    if (!profile) { setResult({ status: 'invalid', message: 'Enter age, height and current weight to calculate personalized estimates.' }); return; }
    const next = calculatePersonalizedMacroGoals(profile); setResult(next);
    if (next.status === 'ready') { setGoalDraft(targetDraft({ ...savedGoals, ...next.targets })); setGoalDraftTouched(false); setRecommendationDraftAvailable(true); setEditing(false); setShowProfile(false); }
  };
  const changeGoal = (key: EditableGoal | 'water', value: string) => {
    setGoalDraftTouched(true);
    if (key !== 'calories' && key !== 'water') {
      setManualNutrientEdits(old => new Set([...old, key]));
    }
    setGoalDraft(old => {
      const next = { ...old, [key]: value };
      if (key !== 'calories' || !allowCalorieDefaults) return next;

      const defaults = calculateCalorieBasedGoals(Number(value));
      for (const nutrient of calorieBasedNutrients) {
        if (!manualNutrientEdits.has(nutrient)) next[nutrient] = defaults ? String(defaults[nutrient]) : '';
      }
      return next;
    });
  };
  const parsedGoals = useMemo(() => Object.fromEntries([...editableGoals, 'water' as const].flatMap(key => {
    const value = goalDraft[key].trim() === '' ? undefined : Number(goalDraft[key]);
    return value === undefined ? [] : [[key, value]];
  })) as Partial<MacroTargets>, [goalDraft]);
  const difference = macroEnergyDifference(parsedGoals);
  const saveCustom = async () => {
    if (!memberReady) return;
    if (editableGoals.some(key => goalDraft[key].trim() === '')) { setResult({ status: 'invalid', message: 'Enter calories, protein, carbohydrates, fat and fiber before saving custom goals.' }); return; }
    const validation = validateMemberGoalValues(parsedGoals);
    if (!validation.valid) { setResult({ status: 'invalid', message: validation.message }); return; }
    const saved = await onSaveCustom({ ...savedGoals, ...parsedGoals } as SavedTargets, profile);
    if (saved) { setEditing(false); setGoalDraftTouched(false); setRecommendationDraftAvailable(false); }
  };
  const beginEdit = () => {
    setGoalDraft(prepareGoalDraft({ ...savedGoals, ...(recommendationDraftAvailable && current ? current.targets : {}) }));
    setManualNutrientEdits(new Set());
    setGoalDraftTouched(false);
    setEditing(true);
  };
  const useRecommended = () => { if (!profile || !current || !memberReady) return; onApply(profile, current.targets); setGoalDraft(targetDraft({ ...savedGoals, ...current.targets })); setGoalDraftTouched(false); setEditing(false); setRecommendationDraftAvailable(false); };
  const keepCurrent = () => { setGoalDraft(targetDraft(savedGoals)); setGoalDraftTouched(false); setEditing(false); setRecommendationDraftAvailable(false); };
  const selectedGoal = profile?.goal || initialProfile?.goal || (savedPresent ? 'custom' : 'maintain');
  const displayGoal = ({ lose_weight: 'Lose weight', maintain: 'Maintain weight', build_muscle: 'Build muscle', custom: 'Custom calorie target' } as const)[selectedGoal];
  const ratio = (value: number, max: number) => `${Math.max(0, Math.min(100, value / Math.max(1, max) * 100))}%`;
  const targets = current?.targets;
  const calorieShare = targets ? [targets.protein * 4, targets.carbs * 4, targets.fat * 9] : [];
  const shareTotal = calorieShare.reduce((sum, value) => sum + value, 0) || 1;
  const inputProps = { keyboardType: 'decimal-pad' as const, returnKeyType: 'done' as const, onSubmitEditing: Keyboard.dismiss };

  return <View style={styles.card}>
    <View style={styles.sectionRow}><View style={{ flex: 1 }}><Text style={styles.heading}>Your Nutrition Goals</Text><Text style={styles.sub}>Personalized estimates with your saved choices kept separate.</Text></View><TouchableOpacity accessibilityRole="button" accessibilityLabel="Dismiss numeric keyboard" onPress={Keyboard.dismiss} style={{ padding: 8 }}><Text style={styles.goldLink}>Done</Text></TouchableOpacity></View>
    {!!savedPresent && <View style={box}><Text style={eyebrow}>CURRENTLY SAVED</Text><Text style={savedValue}>{savedGoals.calories == null ? 'Calories not set' : `${savedGoals.calories.toLocaleString()} kcal/day`}</Text><Text style={muted}>{editableGoals.slice(1).map(key => savedGoals[key] == null ? `${key}: not set` : `${key}: ${savedGoals[key]} g`).join(' · ')}</Text></View>}
    {current ? <View style={summary}>
      <Text style={eyebrow}>RECOMMENDED STARTING ESTIMATE</Text><Text style={goalTitle}>{displayGoal}</Text>
      <Text style={calorieValue}>{targets!.calories.toLocaleString()} <Text style={calorieUnit}>kcal/day</Text></Text>
      <Text style={muted}>Estimated maintenance {current.maintenanceCaloriesKcal.toLocaleString()} kcal/day{current.maintenanceRangeKcal ? ` · equation range ${current.maintenanceRangeKcal[0].toLocaleString()}–${current.maintenanceRangeKcal[1].toLocaleString()}` : ''}</Text>
      <Text style={muted}>{current.calorieAdjustmentDescription}</Text>
      <View accessible accessibilityLabel={`Macro distribution: ${targets!.protein} grams protein, ${targets!.carbs} grams carbohydrates, ${targets!.fat} grams fat`} style={bar}><View style={{ width: ratio(calorieShare[0], shareTotal), backgroundColor: '#B78B43' }}/><View style={{ width: ratio(calorieShare[1], shareTotal), backgroundColor: '#26745F' }}/><View style={{ width: ratio(calorieShare[2], shareTotal), backgroundColor: '#84A89A' }}/></View>
      <View style={metrics}><Metric label="Protein" value={`${targets!.protein} g`}/><Metric label="Carbs" value={`${targets!.carbs} g`}/><Metric label="Fat" value={`${targets!.fat} g`}/></View>
      <Text style={muted}>Fiber {targets!.fiber} g/day · a separate target</Text>
      <TouchableOpacity accessibilityRole="button" accessibilityState={{ expanded: showWhy }} onPress={() => setShowWhy(value => !value)} style={expandButton}><Text style={buttonText}>{showWhy ? 'Hide' : 'Why these numbers?'}</Text><Text style={buttonText}>{showWhy ? '−' : '+'}</Text></TouchableOpacity>
      {showWhy && <View style={{ paddingTop: 8 }}>{current.notes.map((note, index) => <Text key={`${index}:${note}`} style={styles.bodyText}>• {note}</Text>)}<Text style={styles.bodyText}>Resting energy uses Mifflin–St Jeor. Estimated maintenance applies an activity multiplier. Protein, the 55/45 carbohydrate/fat split, weight adjustments and fiber density are Soulanova-selected estimates, not official clinical targets. Rounded macro differences are expected.</Text><Text style={styles.attribution}>Mifflin MD et al., AJCN 1990;51(2):241–247 (PMID 2305711). Protein context: Morton RW et al., BJSM 2018 (PMID 28698222). These estimates are not a medical prescription.</Text></View>}
    </View> : <View style={box}><Text style={eyebrow}>PERSONALIZED ESTIMATE</Text><Text style={muted}>Add or review your profile inputs, then calculate a starting recommendation.</Text></View>}
    {!current && editableGoals.every(key => typeof savedGoals[key] === 'number') && <View style={summary}>
      <Text style={eyebrow}>CURRENTLY SAVED GOALS</Text><Text style={goalTitle}>{displayGoal}</Text><Text style={calorieValue}>{savedGoals.calories!.toLocaleString()} <Text style={calorieUnit}>kcal/day</Text></Text>
      <View accessible accessibilityLabel={`Saved macro distribution: ${savedGoals.protein} grams protein, ${savedGoals.carbs} grams carbohydrates, ${savedGoals.fat} grams fat`} style={bar}><View style={{ width: ratio((savedGoals.protein || 0) * 4, Math.max(1, (savedGoals.protein || 0) * 4 + (savedGoals.carbs || 0) * 4 + (savedGoals.fat || 0) * 9)), backgroundColor: '#B78B43' }}/><View style={{ width: ratio((savedGoals.carbs || 0) * 4, Math.max(1, (savedGoals.protein || 0) * 4 + (savedGoals.carbs || 0) * 4 + (savedGoals.fat || 0) * 9)), backgroundColor: '#26745F' }}/><View style={{ width: ratio((savedGoals.fat || 0) * 9, Math.max(1, (savedGoals.protein || 0) * 4 + (savedGoals.carbs || 0) * 4 + (savedGoals.fat || 0) * 9)), backgroundColor: '#84A89A' }}/></View>
      <View style={metrics}><Metric label="Protein" value={`${savedGoals.protein} g`}/><Metric label="Carbs" value={`${savedGoals.carbs} g`}/><Metric label="Fat" value={`${savedGoals.fat} g`}/></View><Text style={muted}>Fiber {savedGoals.fiber} g/day</Text>
    </View>}
    {!!savedPresent && current && <Text style={statusText}>{savedGoals.calories === targets?.calories && savedGoals.protein === targets?.protein && savedGoals.carbs === targets?.carbs && savedGoals.fat === targets?.fat && savedGoals.fiber === targets?.fiber ? 'Saved goals match this recommendation.' : 'This recommendation is separate from your currently saved goals.'}</Text>}
    {result && result.status !== 'ready' && <Text accessibilityRole="alert" style={styles.error}>{result.message}</Text>}
    {!editing && <View style={actionRow}><Action label="Edit Goals" onPress={beginEdit}/></View>}
    {editing && <View style={editBox}>
      <View style={styles.sectionRow}><View style={{ flex: 1 }}><Text style={styles.tileTitle}>Edit or override goals</Text><Text style={muted}>{goalDraftTouched ? 'UNSAVED CUSTOM EDITS' : current && recommendationDraftAvailable ? 'Prefilled from the new recommendation' : savedPresent ? 'Review your daily targets' : 'Set your daily targets'}</Text></View><TouchableOpacity accessibilityRole="button" onPress={Keyboard.dismiss}><Text style={styles.goldLink}>Done</Text></TouchableOpacity></View>
      {allowCalorieDefaults && <Text style={muted}>Starting values use a 2,000-calorie reference and adult dietary reference ranges. Change the calories to recalculate protein, carbs, fat and fiber, or edit any amount before saving.</Text>}
      {editableGoals.map(key => <View key={key}><Text style={styles.label}>{labels[key]}</Text><TextInput {...inputProps} accessibilityLabel={labels[key]} placeholder={`Enter ${labels[key].toLowerCase()}`} style={styles.input} value={goalDraft[key]} onChangeText={value => changeGoal(key, value)}/></View>)}
      <Text style={styles.label}>Water · ml/day · optional, manually selected</Text><TextInput {...inputProps} accessibilityLabel="Water daily goal in milliliters, optional" placeholder="No recommendation" style={styles.input} value={goalDraft.water} onChangeText={value => changeGoal('water', value)}/>
      {difference !== null && <Text style={difference === 0 ? muted : styles.note}>4/4/9 macro energy is {Math.abs(difference)} kcal {difference < 0 ? 'below' : 'above'} the calorie target. This is shown for transparency; whole-gram values and personal choices can differ.</Text>}
      <Text style={muted}>Water is not estimated or changed here. A previously saved, member-selected water goal is preserved.</Text>
      <TouchableOpacity accessibilityRole="button" disabled={!memberReady} style={[styles.button, !memberReady && styles.disabled]} onPress={saveCustom}><Text style={styles.buttonText}>Save Custom Goals</Text></TouchableOpacity>
      {!!savedPresent && <TouchableOpacity accessibilityRole="button" onPress={keepCurrent} style={styles.secondaryButton}><Text style={styles.secondaryButtonText}>Keep Current Goals</Text></TouchableOpacity>}
      {!savedPresent && <TouchableOpacity accessibilityRole="button" onPress={() => { setEditing(false); setGoalDraftTouched(false); }} style={styles.secondaryButton}><Text style={styles.secondaryButtonText}>Cancel</Text></TouchableOpacity>}
    </View>}
    {current && !editing && <View style={actionRow}><TouchableOpacity accessibilityRole="button" disabled={!memberReady} onPress={useRecommended} style={primary}><Text style={styles.buttonText}>{savedPresent ? 'Use Recommended Goals' : 'Save Recommended Goals'}</Text></TouchableOpacity>{savedPresent && <TouchableOpacity accessibilityRole="button" onPress={keepCurrent} style={secondary}><Text style={styles.secondaryButtonText}>Keep Current Goals</Text></TouchableOpacity>}</View>}
    <TouchableOpacity accessibilityRole="button" accessibilityState={{ expanded: showProfile }} onPress={() => setShowProfile(value => !value)} style={expandButton}><Text style={buttonText}>Profile measurements & calculation inputs</Text><Text style={buttonText}>{showProfile ? '−' : '+'}</Text></TouchableOpacity>
    {showProfile && <View>
      <Text style={muted}>Profile details are used only to calculate estimates and stay with this member on this device.</Text>
      <Text style={styles.label}>Age · years</Text><TextInput {...inputProps} accessibilityLabel="Age in years" style={styles.input} placeholder="e.g. 35" value={draft.age} onChangeText={value => set('age', value)}/>
      <Text style={styles.label}>Measurement units</Text>{chips([{ value: 'imperial' as const, label: 'Feet/inches · pounds' }, { value: 'metric' as const, label: 'Centimeters · kilograms' }], draft.unitSystem, changeUnitSystem, styles, 'Measurement units')}
      {draft.unitSystem === 'imperial' ? <><Text style={styles.label}>Height</Text><View style={styles.sectionRow}><TextInput {...inputProps} accessibilityLabel="Height in feet" style={[styles.input,{ flex:1 }]} placeholder="Feet" value={draft.heightFeet} onChangeText={value => set('heightFeet', value)}/><TextInput {...inputProps} accessibilityLabel="Height in inches" style={[styles.input,{ flex:1 }]} placeholder="Inches" value={draft.heightInches} onChangeText={value => set('heightInches', value)}/></View><NumberInput label="Current weight · pounds" value={draft.weight} onChange={value => set('weight', value)} styles={styles} inputProps={inputProps}/><NumberInput label="Optional target weight · pounds" value={draft.targetWeight} onChange={value => set('targetWeight', value)} styles={styles} inputProps={inputProps}/></> : <><NumberInput label="Height · centimeters" value={draft.heightCm} onChange={value => set('heightCm', value)} styles={styles} inputProps={inputProps}/><NumberInput label="Current weight · kilograms" value={draft.weight} onChange={value => set('weight', value)} styles={styles} inputProps={inputProps}/><NumberInput label="Optional target weight · kilograms" value={draft.targetWeight} onChange={value => set('targetWeight', value)} styles={styles} inputProps={inputProps}/></>}
      <TouchableOpacity accessibilityRole="button" accessibilityState={{ expanded: showAssumptions }} onPress={() => setShowAssumptions(value => !value)} style={expandButton}><Text style={buttonText}>Calculation assumptions</Text><Text style={buttonText}>{showAssumptions ? '−' : '+'}</Text></TouchableOpacity>
      {showAssumptions && <View><Text style={styles.label}>Metabolic equation input</Text><Text style={muted}>Mifflin–St Jeor uses male/female study-category constants. This is an equation input, not gender identity. Not provided shows a range and uses its midpoint.</Text>{chips([{ value: 'not_provided' as const, label: 'Not provided' }, { value: 'female_equation' as const, label: 'Female equation' }, { value: 'male_equation' as const, label: 'Male equation' }], draft.estimationSex, value => set('estimationSex', value), styles, 'Metabolic equation category')}
        <Text style={styles.label}>Typical activity</Text>{chips([{ value: 'sedentary' as const, label: 'Mostly sitting' }, { value: 'light' as const, label: 'Light' }, { value: 'moderate' as const, label: 'Moderate' }, { value: 'high' as const, label: 'High' }], draft.activityLevel, value => set('activityLevel', value), styles, 'Activity level')}
        <Text style={styles.label}>Weight goal</Text>{chips([{ value: 'lose_weight' as const, label: 'Lose weight' }, { value: 'maintain' as const, label: 'Maintain' }, { value: 'build_muscle' as const, label: 'Build muscle' }, { value: 'custom' as const, label: 'Custom' }], draft.goal, value => set('goal', value), styles, 'Nutrition goal')}
        {draft.goal === 'lose_weight' && <>{chips([{ value: '5' as const, label: '5%' }, { value: '10' as const, label: '10%' }, { value: '15' as const, label: '15%' }, { value: '20' as const, label: '20%' }], draft.deficit, value => set('deficit', value), styles, 'Weight loss adjustment')}<Text style={styles.note}>Deficit is capped at 500 kcal/day, with a 1,200 kcal app guardrail. This is not a clinical safety guarantee.</Text></>}
        {draft.goal === 'custom' && <NumberInput label="Custom calculation calorie target · kcal/day" value={draft.customCalories} onChange={value => set('customCalories', value)} styles={styles} inputProps={inputProps}/>}
      </View>}
      <TouchableOpacity accessibilityRole="button" accessibilityState={{ expanded: showHealth }} onPress={() => setShowHealth(value => !value)} style={expandButton}><Text style={buttonText}>Health considerations & estimate limits</Text><Text style={buttonText}>{showHealth ? '−' : '+'}</Text></TouchableOpacity>
      {showHealth && <View><TouchableOpacity accessibilityRole="checkbox" accessibilityState={{ checked: draft.needsGuidance }} onPress={() => { set('needsGuidance', !draft.needsGuidance); setResult({ status: 'needs_guidance', message: 'Automated targets are paused. Manual goals remain available.' }); }} style={styles.tile}><Text style={styles.tileTitle}>{draft.needsGuidance ? '☑' : '☐'} I need individualized nutrition guidance</Text></TouchableOpacity><Text style={styles.note}>For general wellness only, not a diagnosis or prescription. Pregnancy, breastfeeding, eating-disorder history, chronic conditions, medication-related nutrition needs and clinician-directed diets warrant individualized professional guidance. Automated estimates are limited to adults ages 19–78.</Text></View>}
      <TouchableOpacity accessibilityRole="button" onPress={Keyboard.dismiss} style={styles.secondaryButton}><Text style={styles.secondaryButtonText}>Done entering profile</Text></TouchableOpacity>
      <TouchableOpacity accessibilityRole="button" style={styles.button} onPress={calculate}><Text style={styles.buttonText}>Calculate recommendations</Text></TouchableOpacity>
    </View>}
    {!!savedPresent && <TouchableOpacity accessibilityRole="button" onPress={onClear} style={styles.secondaryButton}><Text style={styles.secondaryButtonText}>Reset saved goals</Text></TouchableOpacity>}
    {!memberReady && <Text style={styles.note}>Sign in and wait for this member’s private settings to load before saving.</Text>}
  </View>;
}

function Metric({ label, value }: { label: string; value: string }) { return <View style={metric}><Text style={metricValue}>{value}</Text><Text style={metricLabel}>{label}</Text></View>; }
function NumberInput({ label, value, onChange, styles, inputProps }: { label: string; value: string; onChange: (value: string) => void; styles: Record<string, any>; inputProps: Record<string, unknown> }) { return <><Text style={styles.label}>{label}</Text><TextInput {...inputProps} accessibilityLabel={label} keyboardType="decimal-pad" style={styles.input} placeholder="Optional" value={value} onChangeText={onChange}/></>; }
function Action({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) { return <TouchableOpacity accessibilityRole="button" disabled={disabled} onPress={onPress} style={[secondary, disabled && { opacity: 0.5 }]}><Text style={actionText}>{label}</Text></TouchableOpacity>; }
const box = { backgroundColor: '#F7F8F5', borderRadius: 13, padding: 12, marginTop: 10 };
const summary = { backgroundColor: '#FBF8EF', borderColor: '#E5D5AC', borderWidth: 1, borderRadius: 16, padding: 15, marginTop: 12 };
const editBox = { backgroundColor: '#F7F8F5', borderRadius: 14, padding: 13, marginTop: 12 };
const eyebrow = { fontSize: 10, fontWeight: '900' as const, letterSpacing: 1, color: '#7B6636' };
const savedValue = { color: '#173238', fontSize: 18, fontWeight: '800' as const, marginTop: 4 };
const goalTitle = { color: '#173238', fontSize: 16, fontWeight: '800' as const, marginTop: 7 };
const calorieValue = { color: '#086B63', fontSize: 31, fontWeight: '900' as const, marginTop: 4, marginBottom: 4 };
const calorieUnit = { color: '#53685F', fontSize: 14, fontWeight: '700' as const };
const muted = { color: '#72867E', fontSize: 12, lineHeight: 17, marginTop: 5 };
const bar = { height: 13, borderRadius: 8, overflow: 'hidden' as const, flexDirection: 'row' as const, marginTop: 12, backgroundColor: '#E7EDE8' };
const metrics = { flexDirection: 'row' as const, gap: 7, marginTop: 10, marginBottom: 8 };
const metric = { flex: 1, backgroundColor: '#ECF5F1', paddingVertical: 9, borderRadius: 11, alignItems: 'center' as const };
const metricValue = { fontSize: 16, fontWeight: '900' as const, color: '#086B63' };
const metricLabel = { color: '#72867E', fontSize: 10, marginTop: 2 };
const expandButton = { paddingVertical: 11, borderTopWidth: 1, borderTopColor: '#E6EBE7', marginTop: 7, flexDirection: 'row' as const, justifyContent: 'space-between' as const, gap: 8 };
const buttonText = { color: '#24584B', fontSize: 13, fontWeight: '800' as const };
const actionRow = { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: 8, marginTop: 10 };
const secondary = { flexGrow: 1, flexBasis: '44%' as const, backgroundColor: '#F4F2E9', padding: 11, borderRadius: 11, alignItems: 'center' as const, justifyContent: 'center' as const, borderWidth: 1, borderColor: '#E2D8BE' };
const primary = { flexGrow: 1, flexBasis: '48%' as const, backgroundColor: '#086B63', padding: 12, borderRadius: 11, alignItems: 'center' as const, justifyContent: 'center' as const };
const actionText = { color: '#24584B', fontSize: 12, lineHeight: 17, textAlign: 'center' as const, fontWeight: '800' as const };
const statusText = { color: '#65796F', fontSize: 11, marginTop: 7 };
