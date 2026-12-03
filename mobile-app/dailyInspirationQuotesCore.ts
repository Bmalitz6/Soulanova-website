/**
 * Original Soulanova daily encouragement copy. These are not quotations from
 * third-party authors; the stable IDs allow a per-member shuffled rotation.
 */
const SUBJECTS = [
  'A quiet start', 'One steady breath', 'A kind choice', 'A short walk', 'A gentle stretch',
  'A nourishing meal', 'A moment of rest', 'A glass of water', 'A supportive conversation',
  'One honest check-in', 'A mindful pause', 'A thoughtful boundary', 'A good night of sleep',
  'A slower morning', 'A short break', 'A small win', 'A patient return', 'A simple plan',
  'A little sunlight', 'A new attempt', 'A balanced meal', 'A calm evening', 'A minute outdoors',
  'A thoughtful reflection', 'A day lived at your pace',
] as const;

const ENDINGS = [
  'can be a good place to begin',
  'is progress in its own quiet way',
  'can make room for a gentler next step',
  'deserves to be noticed',
  'is enough for this moment',
  'can help you return to what matters',
  'can be small and still matter',
  'does not need to be perfect to count',
  'can support a kinder rhythm',
  'is one way to care for yourself',
  'can help you begin again',
  'may be exactly the right pace today',
  'can make space for tomorrow',
  'is worth recognizing',
  'can remind you that change takes time',
] as const;

export type DailyInspirationQuote = Readonly<{ id: string; text: string; rights: 'original-soulanova' }>;

export const DAILY_INSPIRATION_QUOTES: readonly DailyInspirationQuote[] = Object.freeze(
  SUBJECTS.flatMap(subject => ENDINGS.map(ending => `${subject} ${ending}.`))
    .slice(0, 365)
    .map((text, index) => Object.freeze({ id: `soulanova-original-${String(index + 1).padStart(3, '0')}`, text, rights: 'original-soulanova' as const })),
);

export type DailyInspirationRotation = Readonly<{
  version: 1;
  cycle: number;
  remaining: readonly string[];
  assignments: Readonly<Record<string, string>>;
}>;

const quoteIds = new Set(DAILY_INSPIRATION_QUOTES.map(quote => quote.id));
const quoteById = new Map(DAILY_INSPIRATION_QUOTES.map(quote => [quote.id, quote]));

export function validDailyInspirationRotation(value: unknown): value is DailyInspirationRotation {
  if (!value || typeof value !== 'object') return false;
  const state = value as Partial<DailyInspirationRotation>;
  if (state.version !== 1 || !Number.isSafeInteger(state.cycle) || (state.cycle ?? -1) < 0 || !Array.isArray(state.remaining) || !state.assignments || typeof state.assignments !== 'object' || Array.isArray(state.assignments)) return false;
  if (new Set(state.remaining).size !== state.remaining.length || state.remaining.some(id => typeof id !== 'string' || !quoteIds.has(id))) return false;
  return Object.entries(state.assignments).every(([day, id]) => /^\d{4}-\d{2}-\d{2}$/.test(day) && typeof id === 'string' && quoteIds.has(id));
}

function shuffled<T>(items: T[], random: () => number): T[] {
  for (let index = items.length - 1; index > 0; index--) {
    const sample = random();
    const swap = Math.max(0, Math.min(index, Math.floor(sample * (index + 1))));
    [items[index], items[swap]] = [items[swap], items[index]];
  }
  return items;
}

function localDateOffset(day: string, offset: number): string {
  const [year, month, date] = day.split('-').map(Number);
  const result = new Date(year, month - 1, date + offset);
  return `${result.getFullYear()}-${String(result.getMonth() + 1).padStart(2, '0')}-${String(result.getDate()).padStart(2, '0')}`;
}

/** Assign one stable, shuffled quote per motivation reminder date. Persist the returned state before scheduling OS notifications. */
export function assignDailyInspirationQuotes(
  input: DailyInspirationRotation | null,
  dates: readonly string[],
  today: string,
  random: () => number = Math.random,
): { state: DailyInspirationRotation; quotesByDate: Readonly<Record<string, DailyInspirationQuote>> } {
  const valid = input && validDailyInspirationRotation(input);
  let cycle = valid ? input.cycle : 0;
  let remaining = valid ? [...input.remaining] : shuffled(DAILY_INSPIRATION_QUOTES.map(quote => quote.id), random);
  const assignments: Record<string, string> = valid ? { ...input.assignments } : {};
  const cutoff = localDateOffset(today, -7);
  for (const date of Object.keys(assignments)) if (date < cutoff) delete assignments[date];
  const uniqueDates = [...new Set(dates)].filter(date => /^\d{4}-\d{2}-\d{2}$/.test(date)).sort();
  for (const date of uniqueDates) {
    if (assignments[date]) continue;
    if (remaining.length === 0) {
      cycle += 1;
      remaining = shuffled(DAILY_INSPIRATION_QUOTES.map(quote => quote.id), random);
    }
    const id = remaining.pop();
    if (!id) throw new Error('Daily inspiration quote rotation is unavailable.');
    assignments[date] = id;
  }
  const quotesByDate = Object.fromEntries(uniqueDates.map(date => [date, quoteById.get(assignments[date])!])) as Record<string, DailyInspirationQuote>;
  return { state: Object.freeze({ version: 1, cycle, remaining: Object.freeze(remaining), assignments: Object.freeze(assignments) }), quotesByDate: Object.freeze(quotesByDate) };
}

