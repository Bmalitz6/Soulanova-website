import {premiumStyles} from '../../../../design/styles';
import React, { useState } from 'react';
import { Keyboard, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { Club, Unit } from '../domain/types';
import { recommend } from '../domain/golf';
import { bagRows, saveBag, toggleClub } from '../domain/bag';
import {SectionHeading} from './HostPresentation';
import { GolfIcon } from './GolfGraphics';
import { Button, Card, colors, Field, Note, s, Title } from './ui';
export function Bag({ clubs, unit, onSave, sessionOnly=false }: { sessionOnly?:boolean; clubs: Club[]; unit: Unit; onSave: (clubs: Club[]) => Promise<void> }) {
  const [rows, setRows] = useState(() => bagRows(clubs)), [target, setTarget] = useState(''), [error, setError] = useState(''), [saved, setSaved] = useState(''), [saving, setSaving] = useState(false);
  const selected = rows.filter(c => c.selected).length;
  const result = recommend(clubs, Number(target) * (unit === 'm' ? 1 / .9144 : 1)); // advisor uses the saved bag only
  async function save() {
    Keyboard.dismiss(); setError(''); setSaved('');
    try { const bag = saveBag(rows); setSaving(true); await onSave(bag); setSaved(sessionOnly?'DEMO bag saved for this session only.':'My Bag saved on this phone.'); }
    catch (e) { setError((e as Error).message); }
    finally { setSaving(false); }
  }
  return <><View style={[s.row, { justifyContent: 'space-between' }]}><SectionHeading title="Your personal setup" detail="Carry distances, tailored to you."/><View style={b.count}><GolfIcon kind="bag" /><Text style={b.countText}>{selected}/14</Text></View></View><Note>Select your clubs and enter your usual carry in yards. Leave unmeasured carries blank. Putter counts toward 14 but is excluded from the advisor.</Note>
    <View style={b.table}><View style={b.tableHead}><Text style={[b.columnLabel, { width: 44 }]}>USE</Text><Text style={[b.columnLabel, { flex: 1 }]}>CLUB</Text><Text style={[b.columnLabel, { width: 96, textAlign: 'right' }]}>CARRY · YD</Text></View>
    {rows.map((club, index) => <View key={club.id} style={[b.tableRow, index % 2 === 0 && { backgroundColor: '#FAFBF6' }, club.selected && { backgroundColor: '#EEF3E9', borderLeftColor: colors.gold }]}>
      <Pressable accessibilityRole="checkbox" accessibilityLabel={`Select ${club.name}`} accessibilityState={{ checked: club.selected }} onPress={() => { try { setRows(toggleClub(rows, club.id)); setError(''); setSaved(''); } catch (e) { setError((e as Error).message); } }} style={b.checkTouch}><View style={[b.check, club.selected && b.checked]}><Text style={{ color: '#fff', fontWeight: '800' }}>{club.selected ? '✓' : ''}</Text></View></Pressable>
      <View style={{ marginRight: 7 }}><GolfIcon kind={club.putter ? 'ball' : 'club'} size={18} color={club.selected ? colors.forest : '#74836C'} /></View><View style={{ flex: 1, paddingRight: 8 }}><Text style={b.clubName}>{club.name}</Text>{club.legacy && <Text style={s.note}>Saved custom club</Text>}</View>
      <TextInput accessibilityLabel={`Carry yards for ${club.name}`} accessibilityState={{ disabled: !club.selected }} editable={club.selected} value={club.carryText} onChangeText={value => { setRows(r => r.map(c => c.id === club.id ? { ...c, carryText: value } : c)); setSaved(''); }} placeholder="—" placeholderTextColor="#7B8275" keyboardType="decimal-pad" inputAccessoryViewID={Platform.OS === 'ios' ? 'soulgolf-numeric-done' : undefined} returnKeyType="done" onSubmitEditing={Keyboard.dismiss} selectTextOnFocus maxLength={7} style={[b.carry, !club.selected && { backgroundColor: '#F0F1E9', color: '#707A6A' }]} />
    </View>)}</View>
    {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}{!!saved && <Text accessibilityLiveRegion="polite" style={{ color: colors.teal, fontWeight: '600' }}>{saved}</Text>}<Button title={saving ? 'Saving…' : 'Save My Bag'} onPress={save} disabled={saving} /><Note>{sessionOnly?'DEMO only · no device storage. Restart clears this fictional session bag.':'Saved locally in this prototype. Your selections and yardages restore after restart.'}</Note>
    <Card><View style={s.row}><GolfIcon kind="gps" /><Title>Club Advisor</Title></View><Field label={`Try a target (${unit})`} value={target} onChangeText={setTarget} numeric /><Text style={s.title}>{result ? result.club.name : 'Enter a target distance'}</Text><Note>{result ? `Estimated from your saved carry distances. ${result.beyondBag ? 'Beyond your longest carry; plan a layup.' : ''}` : 'Save measured carry distances to receive an estimate.'} Wind, slope, lie and rollout are not included.</Note></Card>
  </>;
}
const b = StyleSheet.create(premiumStyles({ columnLabel: { color: '#F8F8ED', fontSize: 10, fontWeight: '700', letterSpacing: 1 }, table: { borderRadius: 8, borderWidth: 1, borderColor: colors.line, backgroundColor: '#fff', overflow: 'hidden' }, tableHead: { flexDirection: 'row', paddingHorizontal: 10, paddingVertical: 13, backgroundColor: colors.forest, borderBottomWidth: 2, borderBottomColor: colors.gold, alignItems: 'center' }, tableRow: { flexDirection: 'row', paddingHorizontal: 8, alignItems: 'center', minHeight: 58, borderLeftWidth: 3, borderLeftColor: 'transparent', borderTopWidth: 1, borderTopColor: '#E5E9DF' }, checkTouch: { width: 46, height: 52, alignItems: 'center', justifyContent: 'center' }, check: { width: 24, height: 24, borderWidth: 1.5, borderColor: '#8B9C82', borderRadius: 7, alignItems: 'center', justifyContent: 'center' }, checked: { backgroundColor: colors.forest, borderColor: colors.forest }, clubName: { fontSize: 14, fontWeight: '600', color: colors.ink }, carry: { width: 86, minHeight: 44, marginVertical: 5, borderRadius: 12, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 9, color: colors.ink, textAlign: 'right', fontSize: 18, fontVariant: ['tabular-nums'] }, count: { flexDirection: 'row', gap: 6, backgroundColor: '#E7EDDF', borderWidth: 1, borderColor: '#BDC9B2', borderRadius: 8, padding: 10, alignItems: 'center' }, countText: { color: colors.forest, fontWeight: '700' } },{table:'surface',carry:'input'}));
