/** Host-neutral metadata. The host must use its existing card and private Beta route. */
export const SOULGOLF_PROGRAM_ENTRY = Object.freeze({
  title: 'SoulGolf', badge: 'Beta', icon: 'golf-outline', integrationKey: 'soulgolf',
  syntheticOnly: true,
});
/** Pure preparation only: preserves host records, artwork and callbacks by reference. */
export function prepareSoulGolfProgramOrder<T>(programs: readonly T[], soulGolf: T, title: (program: T) => string): T[] {
  if (title(soulGolf) !== SOULGOLF_PROGRAM_ENTRY.title) throw Error('Expected SoulGolf program card.');
  const walks = programs.filter(program => title(program) === 'SoulWalk');
  const golf = programs.filter(program => title(program) === SOULGOLF_PROGRAM_ENTRY.title);
  if (walks.length !== 1 || golf.length > 1) throw Error('Expected one SoulWalk and at most one SoulGolf card.');
  return [golf[0] ?? soulGolf, walks[0], ...programs.filter(program => !['SoulGolf', 'SoulWalk'].includes(title(program)))];
}
