import type { FoodScoreResult } from './foodScoreEngine.ts';

export type FoodScoreBadge = {
  score: number;
  band: 'Excellent' | 'Good' | 'Moderate' | 'Limited' | 'Poor';
};

const bandForScore = (score: number): FoodScoreBadge['band'] => score >= 80 ? 'Excellent'
  : score >= 60 ? 'Good' : score >= 40 ? 'Moderate' : score >= 20 ? 'Limited' : 'Poor';

/** Only present scores whose score/band pair is internally consistent. */
export function foodScoreBadgeFromResult(result: FoodScoreResult | unknown): FoodScoreBadge | null {
  if (!result || typeof result !== 'object') return null;
  const value = result as { status?: unknown; score?: unknown; band?: unknown };
  if (value.status !== 'scored' || typeof value.score !== 'number' || !Number.isInteger(value.score) || value.score < 0 || value.score > 100) return null;
  const band = bandForScore(value.score);
  return value.band === band ? { score: value.score, band } : null;
}

/** Supports locally saved entries and the legacy `foodScore` field without manufacturing a score. */
export function foodScoreBadgeFromDiaryEntry(entry: unknown): FoodScoreBadge | null {
  if (!entry || typeof entry !== 'object') return null;
  const value = entry as { score?: unknown; foodScore?: unknown; scoreBand?: unknown; foodScoreBand?: unknown };
  const score = typeof value.foodScore === 'number' ? value.foodScore : value.score;
  const band = typeof value.foodScoreBand === 'string' ? value.foodScoreBand : value.scoreBand;
  if (typeof score !== 'number' || !Number.isInteger(score) || score < 0 || score > 100) return null;
  const expectedBand = bandForScore(score);
  return band === expectedBand ? { score, band: expectedBand } : null;
}
