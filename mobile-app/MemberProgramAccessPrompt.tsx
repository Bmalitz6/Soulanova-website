import React from 'react';
import { SafeAreaView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

export default function MemberProgramAccessPrompt({
  programName,
  state,
  onSignIn,
  onRetry,
  onBack,
}: {
  programName: string;
  state: 'sign-in' | 'checking' | 'membership-required' | 'unavailable';
  onSignIn: () => void;
  onRetry: () => void;
  onBack: () => void;
}) {
  const title = state === 'checking' ? 'Checking membership' : state === 'membership-required' ? 'Membership required' : state === 'unavailable' ? 'Can’t verify membership' : 'Sign in to continue';
  const copy = state === 'checking'
    ? 'We’re securely checking your Soulanova membership.'
    : state === 'membership-required'
      ? `${programName} is included with an active Soulanova membership. Choose a membership or contact support if you believe this is an error.`
      : state === 'unavailable'
        ? 'We couldn’t verify your membership just now. Check your connection and try again.'
        : `${programName} is part of your Soulanova member experience. Sign in or create an account to continue.`;
  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.content}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Back to programs" onPress={onBack} style={styles.back}>
          <Ionicons name="arrow-back" size={20} color="#086B63" />
          <Text style={styles.backText}>Programs</Text>
        </TouchableOpacity>
        <View style={styles.card}>
          <View style={styles.icon}><Ionicons name="person-outline" size={27} color="#086B63" /></View>
          <Text accessibilityRole="header" style={styles.title}>{title}</Text>
          <Text style={styles.copy}>{copy}</Text>
          {state === 'checking' ? null : state === 'sign-in' || state === 'membership-required' ? (
            <TouchableOpacity accessibilityRole="button" onPress={onSignIn} style={styles.primary}>
              <Text style={styles.primaryText}>{state === 'sign-in' ? 'Sign in or create account' : 'Open account'}</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity accessibilityRole="button" onPress={onRetry} style={styles.primary}>
              <Text style={styles.primaryText}>Try again</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F7F8F5' },
  content: { flex: 1, paddingHorizontal: 22, paddingTop: 12 },
  back: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 8 },
  backText: { color: '#086B63', fontWeight: '700', fontSize: 15 },
  card: { marginTop: 44, backgroundColor: '#FFFEFA', borderColor: '#DED4BD', borderWidth: 1, borderRadius: 22, padding: 24, alignItems: 'center' },
  icon: { width: 58, height: 58, borderRadius: 20, backgroundColor: '#E8F2EE', alignItems: 'center', justifyContent: 'center', marginBottom: 16 },
  title: { color: '#173238', fontSize: 24, fontWeight: '800', textAlign: 'center' },
  copy: { color: '#607B74', fontSize: 15, lineHeight: 22, textAlign: 'center', marginTop: 12 },
  primary: { minHeight: 52, alignSelf: 'stretch', backgroundColor: '#086B63', borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginTop: 22, paddingHorizontal: 16 },
  primaryText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
});
