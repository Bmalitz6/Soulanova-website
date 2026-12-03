import test from 'node:test';
import assert from 'node:assert/strict';
import { assignDailyInspirationQuotes, DAILY_INSPIRATION_QUOTES, validDailyInspirationRotation } from '../dailyInspirationQuotesCore.ts';

test('daily inspiration library contains 365 unique original Soulanova messages', () => {
  assert.equal(DAILY_INSPIRATION_QUOTES.length, 365);
  assert.equal(new Set(DAILY_INSPIRATION_QUOTES.map(quote => quote.id)).size, 365);
  assert.equal(new Set(DAILY_INSPIRATION_QUOTES.map(quote => quote.text)).size, 365);
  assert.ok(DAILY_INSPIRATION_QUOTES.every(quote => quote.rights === 'original-soulanova' && quote.text.trim().endsWith('.')));
});

test('randomized quote rotation does not repeat until all 365 messages are exhausted', () => {
  const dates = Array.from({ length: 365 }, (_, index) => {
    const day = new Date(2026, 0, 1 + index);
    return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
  });
  const first = assignDailyInspirationQuotes(null, dates, dates[0], () => 0.371);
  const ids = dates.map(date => first.quotesByDate[date].id);
  assert.equal(new Set(ids).size, 365);
  assert.equal(first.state.remaining.length, 0);
  const nextDate = '2027-01-01';
  const next = assignDailyInspirationQuotes(first.state, [nextDate], nextDate, () => 0.371);
  assert.equal(next.state.cycle, 1);
  assert.ok(ids.includes(next.quotesByDate[nextDate].id));
  assert.equal(validDailyInspirationRotation(next.state), true);
});

test('persisted assignment is stable for the same calendar date', () => {
  const first = assignDailyInspirationQuotes(null, ['2026-12-03'], '2026-12-03', () => 0.2);
  const second = assignDailyInspirationQuotes(first.state, ['2026-12-03'], '2026-12-03', () => 0.9);
  assert.equal(second.quotesByDate['2026-12-03'].id, first.quotesByDate['2026-12-03'].id);
});
