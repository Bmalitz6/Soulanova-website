import React from 'react';
import { SafeAreaView, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { yogaProgramOptions } from './yogaNavigation';

type Props = {
  showChairYoga: boolean;
  onBack: () => void;
  onSelectTraditionalYoga: () => void;
  onSelectChairYoga: () => void;
};

const TEAL = '#086B63';
const DARK = '#173238';

export default function YogaProgramSelectionScreen({
  showChairYoga,
  onBack,
  onSelectTraditionalYoga,
  onSelectChairYoga,
}: Props) {
  const options = yogaProgramOptions(showChairYoga);

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Back to Programs" onPress={onBack} style={styles.back}>
          <Ionicons name="arrow-back" size={21} color={TEAL} />
          <Text style={styles.backText}>Programs</Text>
        </TouchableOpacity>
        <View style={styles.heading}>
          <Text style={styles.eyebrow}>SOULANOVA YOGA</Text>
          <Text accessibilityRole="header" style={styles.title}>Choose your practice</Text>
          <Text style={styles.description}>Explore a Yoga program to fit your practice.</Text>
        </View>
        {options.map(option => {
          const select = option.id === 'chair' ? onSelectChairYoga : onSelectTraditionalYoga;
          return (
            <TouchableOpacity
              key={option.id}
              accessibilityRole="button"
              accessibilityLabel={`${option.title}. ${option.subtitle}`}
              activeOpacity={0.8}
              onPress={select}
              style={styles.option}
            >
              <View style={styles.icon}><Ionicons name="leaf-outline" size={24} color={TEAL} /></View>
              <View style={styles.optionCopy}>
                <Text style={styles.optionTitle}>{option.title}</Text>
                <Text style={styles.optionSubtitle}>{option.subtitle}</Text>
                {option.id === 'chair' && <Text style={styles.previewLabel}>OWNER DEVELOPMENT PREVIEW</Text>}
              </View>
              <Ionicons name="chevron-forward" size={21} color={TEAL} />
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F7F8F5' },
  content: { flexGrow: 1, paddingHorizontal: 20, paddingTop: 16, paddingBottom: 32 },
  back: { minHeight: 48, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 8 },
  backText: { color: TEAL, fontSize: 15, fontWeight: '700' },
  heading: { marginTop: 30, marginBottom: 24 },
  eyebrow: { color: TEAL, fontSize: 11, letterSpacing: 1.8, fontWeight: '800' },
  title: { color: DARK, fontSize: 27, fontWeight: '800', marginTop: 8 },
  description: { color: '#68827A', fontSize: 15, lineHeight: 22, marginTop: 7 },
  option: { minHeight: 104, marginBottom: 14, padding: 16, borderRadius: 18, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#DFEAE4', flexDirection: 'row', alignItems: 'center', gap: 13 },
  icon: { width: 46, height: 46, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: '#E5F1EC' },
  optionCopy: { flex: 1, gap: 4 },
  optionTitle: { color: DARK, fontSize: 17, fontWeight: '800' },
  optionSubtitle: { color: '#68827A', fontSize: 13, lineHeight: 18 },
  previewLabel: { color: TEAL, fontSize: 9, letterSpacing: 1.2, fontWeight: '800', marginTop: 4 },
});
