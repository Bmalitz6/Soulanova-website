import React from 'react';
import {Alert, Linking, StyleSheet, Text, TouchableOpacity, View} from 'react-native';
import {colors} from '../design/tokens';

const maintenanceExamples = [
  {age: 30, female: '2,000', male: '2,200'},
  {age: 60, female: '1,800', male: '2,000'},
];

const macroExamples = [
  {name: 'Protein', percent: 20, gramsAt2000: 100, gramsAt1800: 90},
  {name: 'Carbs', percent: 50, gramsAt2000: 250, gramsAt1800: 225},
  {name: 'Fat', percent: 30, gramsAt2000: 67, gramsAt1800: 60},
];

function TutorialSource({label, url}: {label: string; url: string}) {
  const open = () => {
    void Linking.openURL(url).catch(() => Alert.alert('Link unavailable', 'Check your connection and try again.'));
  };
  return (
    <TouchableOpacity accessibilityRole="link" onPress={open} style={styles.link}>
      <Text style={styles.linkText}>{label}</Text>
    </TouchableOpacity>
  );
}

export function SoulFuelNutritionLesson() {
  return (
    <View style={styles.lesson}>
      <Text accessibilityRole="header" style={styles.title}>Calories and macros</Text>
      <View style={styles.section}>
        <Text accessibilityRole="header" style={styles.heading}>Find your maintenance calories</Text>
        <Text style={styles.text}>
          Maintenance is the estimated energy you use at your current weight and activity level. Your age, height, weight, activity, and the sex category used by the equation all help determine your estimate.
        </Text>
        <Text style={styles.text}>
          These examples use Light activity, 170 cm and 70 kg (about 5 ft 7 in and 154 lb). The daily estimates are rounded to the nearest 100 calories.
        </Text>
        <View style={styles.examples}>
          {maintenanceExamples.map(({age, female, male}) => (
            <View key={age} style={styles.exampleRow}>
              <Text style={styles.exampleTitle}>Age {age}</Text>
              <Text style={styles.text}>Female equation {female} kcal/day · Male equation {male} kcal/day</Text>
            </View>
          ))}
        </View>
        <Text style={styles.text}>
          In SoulFuel, open Nutrition Goals to estimate your needs. The calculator is for ages 19–78. Select Not provided for the equation input to see a range and its midpoint.
        </Text>
        <TutorialSource label="USDA daily calorie calculator" url="https://www.nal.usda.gov/human-nutrition-and-food-safety/dri-calculator"/>
      </View>
      <View style={styles.section}>
        <Text accessibilityRole="header" style={styles.heading}>Convert calories into grams</Text>
        <Text style={styles.text}>
          Protein and carbs each provide about 4 calories per gram. Fat provides about 9. The adult Dietary Reference Intake ranges are 10–35% protein, 45–65% carbs, and 20–35% fat. The percentages you choose for this calculation should add up to 100%.
        </Text>
        <View style={styles.examples}>
          <Text style={styles.exampleTitle}>Daily calories × macro percentage ÷ calories per gram</Text>
          <Text style={styles.text}>At 2,000 calories, 2,000 × 0.20 ÷ 4 gives 100 g of protein.</Text>
        </View>
        {macroExamples.map(({name, percent, gramsAt2000, gramsAt1800}) => (
          <View key={name} style={styles.exampleRow}>
            <Text style={styles.exampleTitle}>{name} · {percent}%</Text>
            <Text style={styles.text}>{gramsAt2000} g at 2,000 kcal · {gramsAt1800} g at 1,800 kcal</Text>
          </View>
        ))}
        <Text style={styles.text}>
          Keeping the same percentages while lowering calories reduces the grams. Keeping protein at 100 g while lowering calories from 2,000 to 1,800 raises its share from 20% to about 22%. Rounding to whole grams can shift totals a few calories.
        </Text>
        <Text style={styles.text}>
          SoulFuel’s personalized goals start with a weight-based protein estimate and use the remaining calories to calculate carbs and fat.
        </Text>
        <TutorialSource label="Adult macro ranges" url="https://www.ncbi.nlm.nih.gov/books/NBK610333/"/>
      </View>
      <View style={styles.section}>
        <Text accessibilityRole="header" style={styles.heading}>How a calorie deficit affects weight</Text>
        <Text style={styles.text}>
          A deficit means you take in less energy than your body uses. If your estimated maintenance is 2,000 calories and you average 1,800, your estimated deficit is 200 calories a day.
        </Text>
        <Text style={styles.text}>
          A sustained deficit generally leads to weight loss over time. Your energy needs can change as your weight and activity change, so the pace can slow. Look at the trend over several weeks when deciding whether to adjust your goal.
        </Text>
        <Text style={styles.text}>
          If you’re pregnant or breastfeeding, have a history of disordered eating, or follow a medical diet, get guidance from a registered dietitian before setting a weight-loss target.
        </Text>
        <TutorialSource label="NIH Body Weight Planner" url="https://www.niddk.nih.gov/health-information/weight-management/body-weight-planner"/>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  lesson: {gap: 12, paddingTop: 8},
  title: {color: colors.forest, fontSize: 22, fontWeight: '800'},
  section: {gap: 9, borderWidth: 1, borderColor: colors.line, borderRadius: 12, padding: 12, backgroundColor: colors.surface},
  heading: {color: colors.forest, fontSize: 17, fontWeight: '800'},
  text: {color: colors.muted, fontSize: 15, lineHeight: 22},
  examples: {gap: 6, padding: 10, borderRadius: 8, backgroundColor: colors.mist},
  exampleRow: {gap: 2, paddingVertical: 3},
  exampleTitle: {color: colors.forest, fontSize: 15, fontWeight: '700'},
  link: {minHeight: 44, alignSelf: 'flex-start', justifyContent: 'center'},
  linkText: {color: colors.teal, fontSize: 15, fontWeight: '700', textDecorationLine: 'underline'},
});
