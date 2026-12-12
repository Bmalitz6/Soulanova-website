import type { HoleMapData } from './holeGeometry.ts';
import { individualHoleFeatures, individualHoleReady } from './holeFraming.ts';

export type HoleArtworkState = 'unmapped' | 'line-only' | 'partial-surfaces' | 'surface-preview';
// Do not widen paths or assign nearby context to a hole to satisfy this gate.
export function holeArtworkState(data: HoleMapData | null | undefined): HoleArtworkState {
  if (!individualHoleReady(data ?? null)) return 'unmapped';
  const features = individualHoleFeatures(data!);
  const polygon = (kind: string) => features.some(f => f.properties.kind === kind && f.geometry.type === 'Polygon');
  if (polygon('fairway') && polygon('green') && features.some(f => f.properties.kind === 'tee')) return 'surface-preview';
  if (features.some(f => f.geometry.type === 'Polygon')) return 'partial-surfaces';
  return 'line-only';
}
export function canRenderPremiumHoleThumbnail(data: HoleMapData | null | undefined): boolean {
  return holeArtworkState(data) === 'surface-preview';
}
export function holeArtworkLabel(state: HoleArtworkState): string {
  return { unmapped: 'Hole map unavailable', 'line-only': 'Playing line only · artwork unavailable', 'partial-surfaces': 'Surface data incomplete · artwork unavailable', 'surface-preview': 'Verified surface preview · quality review pending' }[state];
}
