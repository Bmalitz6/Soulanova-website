import type { Club } from './types.ts';
export const STANDARD_CLUBS = [
  ['driver', 'Driver'], ['wood-3', '3 Wood'], ['wood-5', '5 Wood'], ['wood-7', '7 Wood'],
  ['hybrid-3', '3 Hybrid'], ['hybrid-4', '4 Hybrid'], ['hybrid-5', '5 Hybrid'],
  ['iron-4', '4 Iron'], ['iron-5', '5 Iron'], ['iron-6', '6 Iron'], ['iron-7', '7 Iron'], ['iron-8', '8 Iron'], ['iron-9', '9 Iron'],
  ['wedge-pw', 'Pitching Wedge'], ['wedge-gw', 'Gap Wedge'], ['wedge-sw', 'Sand Wedge'], ['wedge-lw', 'Lob Wedge'], ['putter', 'Putter'],
] as const;
export type BagRow = { id: string; name: string; selected: boolean; carryText: string; putter: boolean; legacy?: boolean };
export const isPutter = (club: Pick<Club, 'name'>) => /\bputter\b/i.test(club.name);
const key = (name: string) => name.trim().toLowerCase().replace(/\s+/g, ' ');
export function bagRows(clubs: Club[]): BagRow[] {
  const used = new Set<string>();
  const rows: BagRow[] = STANDARD_CLUBS.map(([id, name]) => {
    const club = clubs.find(c => key(c.name) === key(name));
    if (club) used.add(club.id);
    return { id, name, selected: !!club, carryText: club?.carryYards != null ? String(club.carryYards) : '', putter: name === 'Putter' };
  });
  // Preserve previously entered custom clubs. They remain editable without replacing members' saved measurements.
  return [...rows, ...clubs.filter(c => !used.has(c.id)).map(c => ({ id: `legacy:${c.id}`, name: c.name, selected: true, carryText: c.carryYards === null ? '' : String(c.carryYards), putter: isPutter(c), legacy: true }))];
}
export function toggleClub(rows: BagRow[], id: string): BagRow[] {
  const row = rows.find(c => c.id === id);
  if (!row) return rows;
  if (!row.selected && rows.filter(c => c.selected).length >= 14) throw new Error('Your bag can contain up to 14 clubs. Deselect one to add another.');
  return rows.map(c => c.id === id ? { ...c, selected: !c.selected } : c);
}
export function saveBag(rows: BagRow[]): Club[] {
  const selected = rows.filter(c => c.selected);
  if (selected.length > 14) throw new Error('Select up to 14 clubs, including your putter.');
  return selected.map(c => {
    const text = c.carryText.trim();
    if (text && (!/^\d+(\.\d{1,2})?$/.test(text) || Number(text) <= 0 || Number(text) > 400)) throw new Error(`${c.name}: enter carry yards greater than 0 and up to 400, or leave blank.`);
    return { id: c.id, name: c.name, carryYards: text ? Number(text) : null };
  });
}
