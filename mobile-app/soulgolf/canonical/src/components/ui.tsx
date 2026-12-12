import React from 'react';
import type {StyleProp,ViewStyle} from 'react-native';
import {palette,radii,spacing} from '../theme/tokens';
import { Keyboard, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
export const colors=palette;
export const editorialFont = Platform.OS === 'ios' ? 'Georgia' : 'serif';
export function Button({ title, onPress, secondary = false, disabled = false }: { title: string; onPress: () => void; secondary?: boolean; disabled?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={({ pressed }) => [s.button, secondary && s.secondary, { opacity: disabled ? .45 : pressed ? .7 : 1 }]}><Text style={[s.buttonText, secondary && { color: colors.deep }]}>{title}</Text></Pressable>;
}
export function Card({ children, dark = false, style, testID }: { children: React.ReactNode; dark?: boolean;style?:StyleProp<ViewStyle>;testID?:string }) { return <View testID={testID} style={[s.card, dark && { backgroundColor: colors.deep, borderColor: colors.deep },style]}>{children}</View>; }
export function Title({ children }: { children: React.ReactNode }) { return <Text accessibilityRole="header" style={s.title}>{children}</Text>; }
export function Note({ children }: { children: React.ReactNode }) { return <Text style={s.note}>{children}</Text>; }
export function Field({ label, value, onChangeText, numeric = false, placeholder, zip = false }: { label: string; value: string; onChangeText: (v: string) => void; numeric?: boolean; placeholder?: string; zip?: boolean }) {
  return <View style={{ gap: 7, minWidth: 0 }}><Text style={s.label}>{label}</Text><TextInput accessibilityLabel={label} style={s.input} value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor="#747B70" keyboardType={numeric || zip ? 'number-pad' : 'default'} maxLength={zip ? 5 : undefined} inputAccessoryViewID={Platform.OS === 'ios' && (numeric || zip) ? 'soulgolf-numeric-done' : undefined} returnKeyType="done" onSubmitEditing={Keyboard.dismiss} autoCapitalize="none" autoCorrect={false} /></View>;
}
export const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.cream }, content: { padding: 14, paddingBottom: 20, gap: 12, width: '100%', maxWidth: 680, alignSelf: 'center' },
  card: { borderWidth: 1, borderColor: colors.line, backgroundColor: '#fff', borderRadius: radii.card, borderTopWidth:2,borderTopColor:colors.gold,padding: spacing.md, gap: 10 },
  title: { color: colors.ink, fontFamily: editorialFont, fontSize: 24, lineHeight:29,fontWeight: '500', letterSpacing: -.6 }, note: { color: colors.muted, fontSize: 13, lineHeight: 19 }, label: { color: colors.ink, fontSize: 13, fontWeight: '600' },
  input: { backgroundColor: '#FFFEFA', borderWidth: 1, borderColor: '#7A866E', borderRadius: radii.control, padding: 11, minHeight: 46, fontSize: 17, color: colors.ink },
  button: { minHeight: 46, borderRadius: radii.control, borderWidth:1,borderColor:colors.forest,backgroundColor: colors.forest, justifyContent: 'center', alignItems: 'center', paddingVertical: 11, paddingHorizontal: 14 }, buttonText: { fontSize: 14, fontWeight: '700', color: '#fff', textAlign: 'center', letterSpacing: .2 }, secondary: { backgroundColor: '#FFFEFA', borderWidth: 1, borderColor: colors.gold },
  row: { flexDirection: 'row', gap: 10, flexWrap: 'wrap', alignItems: 'center' }, eyebrow: { color: colors.forest, letterSpacing: 1.8, fontWeight: '700', fontSize: 10 },
  big: { fontSize: 80, fontWeight: '700', fontVariant: ['tabular-nums'], color: '#fff', textAlign: 'center', letterSpacing: -3 }, error: { color: '#8a3020', backgroundColor: '#fff0e5', borderRadius: 8, padding: 12, fontSize: 13, lineHeight: 19 },
});
