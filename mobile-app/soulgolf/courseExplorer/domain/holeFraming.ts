import type { HoleMapData, MapFeature } from './holeGeometry.ts';
import { anchorFeatures, displayCoordinates, displayReady, geometryPoints, mapReady } from './holeGeometry.ts';
import type { Camera } from './mapProjection.ts';
import { fitCamera, viewportExtent } from './mapProjection.ts';
import { distanceMeters } from './golf.ts';
// A solitary green/tee/nearby hazard cannot establish a complete individual hole.
export function individualHoleFeatures(data: HoleMapData | null): MapFeature[] {
  if (!mapReady(data)) return [];
  const explicit = anchorFeatures(data);
  const allPoints = explicit.flatMap(f => geometryPoints(f.geometry));
  if (allPoints.some(p => distanceMeters(allPoints[0], p) > 1200)) return [];
  const paths = explicit.filter(f => f.properties.kind === 'hole' && f.geometry.type === 'LineString');
  if (paths.length > 1) return [];
  if (paths.length === 1) {
    const points = geometryPoints(paths[0].geometry);
    const span = Math.max(...points.map(p => distanceMeters(points[0], p)));
    if (span < 10 || span > 1200) return [];
    return explicit;
  }
  const tees = explicit.filter(f => f.properties.kind === 'tee');
  const greens = explicit.filter(f => f.properties.kind === 'green' && f.geometry.type === 'Polygon');
  if (!tees.length || greens.length !== 1) return [];
  const start = geometryPoints(tees[0].geometry)[0], end = geometryPoints(greens[0].geometry)[0];
  return distanceMeters(start, end) >= 10 && distanceMeters(start, end) <= 1200 ? explicit : [];
}
export function individualHoleReady(data: HoleMapData | null): boolean {
  return individualHoleFeatures(data).length > 0;
}
export function holeFrame(data: HoleMapData | null, width: number, height: number): Camera | null {
  const features = individualHoleFeatures(data);
  if (!features.length || !Number.isFinite(width) || !Number.isFinite(height) || width < 40 || height < 40 || !data) return null;
  // Only explicitly numbered geometry determines the frame. Nearest-hole/context assignments never expand it.
  const points = features.flatMap(f => geometryPoints(f.geometry));
  if (points.some(p => distanceMeters(points[0], p) > 1200)) return null;
  const padding = Math.min(28, Math.max(10, Math.min(width, height) * .065));
  return fitCamera(points, width, height, padding);
}
export function holeFrameKey(data: HoleMapData, camera: Camera, purpose: 'detail' | 'thumbnail'): string {
  const e = viewportExtent(camera);
  return JSON.stringify(['hole-frame-v1', data.courseId, data.hole, data.source, data.license, purpose, camera.width, camera.height, e.xmin, e.ymin, e.xmax, e.ymax]);
}
export function holeMapPresentation(data: HoleMapData | null, overviewOptIn = false): 'hole' | 'overview' | 'unavailable' {
  if (individualHoleReady(data)) return 'hole';
  return overviewOptIn && !!data?.overview && displayReady({ ...data, features: [] }) ? 'overview' : 'unavailable';
}
export const holeRowLayout = { padding: 10, gap: 8, numberWidth: 38, thumbnailWidth: 54, thumbnailHeight: 70, arrowWidth: 14, numberFont: 25 } as const;
export function holeRowFactsWidth(screenWidth: number): number {
  return screenWidth - 36 - 2 - holeRowLayout.padding * 2 - holeRowLayout.gap * 3 - holeRowLayout.numberWidth - holeRowLayout.thumbnailWidth - holeRowLayout.arrowWidth;
}

export function initialMapCamera(data: HoleMapData, width: number, height: number): Camera | null {
  const individual = holeFrame(data,width,height);
  if(individual)return individual;
  const fitted=data.overview&&displayReady(data)?fitCamera(displayCoordinates(data),width,height):null;
  if(fitted&&data.overview&&!data.overview.boundary)fitted.zoom=16;
  return fitted;
}
