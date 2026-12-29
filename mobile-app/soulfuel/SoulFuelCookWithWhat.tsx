import React, {useMemo, useState} from 'react';
import {Keyboard, StyleSheet, Text, TextInput, TouchableOpacity, View} from 'react-native';
import type {SoulFuelRecipe} from '../soulFuelRecipes';
import {fridgeRecipeMatches, parseFridgeIngredients} from './meal-plan-core.mjs';

type Props = {
  recipes: readonly SoulFuelRecipe[];
  loading: boolean;
  onOpenRecipe: (id: string) => void;
};

export function SoulFuelCookWithWhat({recipes, loading, onOpenRecipe}: Props) {
  const [input, setInput] = useState('');
  const [submitted, setSubmitted] = useState<string[] | null>(null);
  const matches = useMemo(() => {
    if (!submitted?.length) return [];
    return fridgeRecipeMatches(recipes.map(recipe => ({id: recipe.id, recipe})), submitted);
  }, [recipes, submitted]);

  function search() {
    Keyboard.dismiss();
    setSubmitted(parseFridgeIngredients(input));
  }

  let status = '';
  if (submitted) {
    if (!submitted.length) status = 'Enter at least one ingredient.';
    else if (matches.length) status = `Found ${matches.length} recipe ${matches.length === 1 ? 'match' : 'matches'}.`;
    else status = loading ? 'Checking the shared library…' : 'No recipes in the library match those ingredients. Try adding another ingredient.';
  }

  return <View style={styles.page}>
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.heading}>Cook With What?</Text>
      <Text style={styles.label}>What do you have?</Text>
      <TextInput
        accessibilityLabel="Ingredients you have"
        accessibilityHint="Separate ingredients with commas or new lines."
        placeholder="Eggs, baby spinach, feta"
        placeholderTextColor="#63786E"
        style={styles.input}
        value={input}
        onChangeText={text => {
          setInput(text);
          setSubmitted(null);
        }}
        multiline
        maxLength={400}
        textAlignVertical="top"
      />
      <Text style={styles.description}>Separate ingredients with commas or new lines.</Text>
      <TouchableOpacity accessibilityRole="button" onPress={search} style={styles.primary}>
        <Text style={styles.primaryText}>Find recipes</Text>
      </TouchableOpacity>
    </View>
    {!!status && <Text accessibilityLiveRegion="polite" style={styles.description}>{status}</Text>}
    {matches.map(({card, have, check, needed}) => <View key={card.id} style={styles.card}>
      <Text accessibilityRole="header" style={styles.recipeTitle}>{card.recipe.title}</Text>
      {have.length > 0 && <Text style={styles.description}><Text style={styles.label}>From your list </Text>{have.join(', ')}</Text>}
      {check.length > 0 && <Text style={styles.description}><Text style={styles.label}>Check the type </Text>{check.join(', ')}</Text>}
      {needed.length > 0 && <Text style={styles.description}><Text style={styles.label}>Also needed </Text>{needed.join(', ')}</Text>}
      {!check.length && !needed.length && <Text style={styles.description}>All ingredients listed. Check the amounts in the recipe.</Text>}
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={`View recipe for ${card.recipe.title}`}
        onPress={() => onOpenRecipe(card.id)}
        style={styles.secondary}
      >
        <Text style={styles.label}>View recipe</Text>
      </TouchableOpacity>
    </View>)}
  </View>;
}

const forest = '#123D32';
const styles = StyleSheet.create({
  page: {gap: 10, marginTop: 10},
  card: {gap: 9, padding: 16, borderRadius: 17, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#DCE9E1'},
  heading: {color: forest, fontSize: 23, fontWeight: '800'},
  recipeTitle: {color: forest, fontSize: 18, fontWeight: '800'},
  label: {color: forest, fontSize: 14, fontWeight: '700'},
  description: {color: '#405B4E', fontSize: 14, lineHeight: 20},
  input: {color: forest, fontSize: 16, minHeight: 72, padding: 10, borderRadius: 10, borderColor: '#ADC3B2', borderWidth: 1, backgroundColor: '#FCFCF7'},
  primary: {alignItems: 'center', justifyContent: 'center', minHeight: 44, padding: 10, borderRadius: 10, backgroundColor: forest},
  primaryText: {color: '#FFFFFF', fontSize: 15, fontWeight: '800'},
  secondary: {alignItems: 'center', justifyContent: 'center', minHeight: 44, padding: 10, borderRadius: 10, backgroundColor: '#E5F2EC'},
});
