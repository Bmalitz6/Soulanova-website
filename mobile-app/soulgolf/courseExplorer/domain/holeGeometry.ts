import type { Coordinate, Feature, Fix, Geometry } from './types.ts';
import { distanceMeters, fixIssue, validCoordinate } from './golf.ts';
import { MERCATOR_LIMIT, mercatorMeters, world } from './mapProjection.ts';
export type MapFeature = Feature & { properties: Feature['properties'] & { assignment?: 'explicit' | 'context'; sourceId?: string; par?: number; licenseApproved?: true } };
export type HoleMapData = { courseId: string; hole: number; features: MapFeature[]; source: string; attribution: string; license: string; licenseApproved?: true; verifiedTargets?: import('./types.ts').Hole['targets']; fetchedAt: number; demo: boolean; note?: string; cache?: boolean; par?: number; overview?: { location: Coordinate; source: string; boundary?: Geometry } };
export type MapSurface = { extent: { xmin: number; ymin: number; xmax: number; ymax: number }; attribution: string };
export type MapTarget = Coordinate & { courseId: string; hole: number; source: string; license: string; label: string; mappingAccuracy: 'unknown' | 'synthetic'; surface?: MapSurface };
export function geometryPoints(g: Geometry): Coordinate[] {
  const coords = g.type === 'Point' ? [g.coordinates] : g.type === 'LineString' ? g.coordinates : g.coordinates.flat();
  return coords.map(p => ({ longitude: p[0], latitude: p[1] }));
}
export function validMapFeature(f: MapFeature): boolean {
  if (!f || !f.geometry || !f.properties || typeof f.properties.kind !== 'string' || !f.properties.source || (!['ODbL-1.0', 'CC0-1.0'].includes(f.properties.license) && f.properties.licenseApproved !== true)) return false;
  if (!['Point', 'LineString', 'Polygon'].includes(f.geometry.type)) return false;
  try {
    const points = geometryPoints(f.geometry);
    if (!points.length || points.length > 10000 || !points.every(p => validCoordinate(p) && Math.abs(p.latitude) <= MERCATOR_LIMIT)) return false;
    if (f.geometry.type === 'LineString' && points.length < 2) return false;
    if (f.geometry.type === 'Polygon' && (!f.geometry.coordinates.length || f.geometry.coordinates.some(r => r.length < 4 || r[0][0] !== r.at(-1)![0] || r[0][1] !== r.at(-1)![1]))) return false;
    return true;
  } catch { return false; }
}
export function anchorFeatures(data: HoleMapData): MapFeature[] {
  return data.features.filter(f => validMapFeature(f) && f.properties.hole === data.hole && f.properties.assignment !== 'context');
}
export function mapCoordinates(data: HoleMapData): Coordinate[] { return anchorFeatures(data).flatMap(f => geometryPoints(f.geometry)); }
export function mapReady(data: HoleMapData | null): data is HoleMapData & { features: [MapFeature, ...MapFeature[]] } {
  if (!data || !data.courseId || !Number.isInteger(data.hole) || data.hole < 1 || data.hole > 36 || !Number.isFinite(data.fetchedAt) || !data.source || !data.attribution || (!['ODbL-1.0', 'CC0-1.0'].includes(data.license) && data.licenseApproved !== true)) return false;
  const points = mapCoordinates(data);
  return points.length > 0 && points.length <= 30000 && points.every(p => distanceMeters(points[0], p) < 2500);
}
export function pointInRing(point: Coordinate, ring: number[][]): boolean {
  const projected = ring.map(p => world({ longitude: p[0], latitude: p[1] })), q = world(point);
  const anchor = projected[0].x, qx = q.x - Math.round(q.x - anchor);
  const xs = projected.map(p => p.x - Math.round(p.x - anchor));
  let inside = false;
  for (let i = 0, j = projected.length - 1; i < projected.length; j = i++) {
    const yi = projected[i].y, yj = projected[j].y, xi = xs[i], xj = xs[j];
    const cross = (qx - xi) * (yj - yi) - (q.y - yi) * (xj - xi);
    if (Math.abs(cross) < 1e-16 && qx >= Math.min(xi, xj) - 1e-14 && qx <= Math.max(xi, xj) + 1e-14 && q.y >= Math.min(yi, yj) - 1e-14 && q.y <= Math.max(yi, yj) + 1e-14) return true;
    if ((yi > q.y) !== (yj > q.y) && qx < (xj - xi) * (q.y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
export function containsPoint(point: Coordinate, geometry: Geometry): boolean {
  return geometry.type === 'Polygon' && pointInRing(point, geometry.coordinates[0]) && !geometry.coordinates.slice(1).some(r => pointInRing(point, r));
}
export function inHoleExtent(data: HoleMapData, point: Coordinate, paddingM = 45): boolean {
  if (!mapReady(data) || !validCoordinate(point) || Math.abs(point.latitude) > MERCATOR_LIMIT) return false;
  const ps = mapCoordinates(data).map(world), q = world(point);
  const anchor = ps[0].x, qx = q.x - Math.round(q.x - anchor);
  const xs = ps.map(p => p.x - Math.round(p.x - anchor)), ys = ps.map(p => p.y);
  const pad = paddingM / (40075016.68557849 * Math.max(.01, Math.cos(point.latitude * Math.PI / 180)));
  return qx >= Math.min(...xs) - pad && qx <= Math.max(...xs) + pad && q.y >= Math.min(...ys) - pad && q.y <= Math.max(...ys) + pad;
}
export function displayReady(data: HoleMapData | null): data is HoleMapData {
  return mapReady(data) || !!(data?.overview && validCoordinate(data.overview.location) && Math.abs(data.overview.location.latitude) <= MERCATOR_LIMIT && data.overview.source && data.license === 'ODbL-1.0');
}
export function displayCoordinates(data: HoleMapData): Coordinate[] {
  return mapReady(data) ? mapCoordinates(data) : data.overview?.boundary ? geometryPoints(data.overview.boundary) : data.overview ? [data.overview.location] : [];
}
function overviewContains(data: HoleMapData, coordinate: Coordinate): boolean {
  return !!data.overview && validCoordinate(coordinate) && distanceMeters(coordinate, data.overview.location) < 1500 && !!data.overview.boundary && containsPoint(coordinate, data.overview.boundary);
}
export function onAerialSurface(data: HoleMapData, coordinate: Coordinate, surface?: MapSurface): boolean {
  if (!data.overview || !surface || surface.attribution !== 'USGS / USDA / The National Map · Public-domain NAIP' || !validCoordinate(coordinate) || Math.abs(coordinate.latitude) > MERCATOR_LIMIT || distanceMeters(coordinate, data.overview.location) > 1500) return false;
  const e = surface.extent;
  if (![e.xmin, e.ymin, e.xmax, e.ymax].every(Number.isFinite) || e.xmin >= e.xmax || e.ymin >= e.ymax || Math.max(e.xmax-e.xmin,e.ymax-e.ymin)>10000) return false;
  const p = mercatorMeters(coordinate);
  return p.x >= e.xmin && p.x <= e.xmax && p.y >= e.ymin && p.y <= e.ymax;
}
export function selectMapTarget(data: HoleMapData | null, coordinate: Coordinate, surface?: MapSurface): MapTarget | null {
  if (!mapReady(data)) {
    if (!displayReady(data) || !(overviewContains(data, coordinate) || onAerialSurface(data, coordinate, surface))) return null;
    return { ...coordinate, courseId: data.courseId, hole: data.hole, source: data.source, license: data.license, label: 'Course overview map point · hole geometry unavailable', mappingAccuracy: 'unknown', surface: onAerialSurface(data, coordinate, surface) ? surface : undefined };
  }
  if (!inHoleExtent(data, coordinate)) return null;
  const hit = data.features.filter(validMapFeature).find(f => /bunker|water|hazard/.test(f.properties.kind) && containsPoint(coordinate, f.geometry)) ?? data.features.filter(validMapFeature).find(f => containsPoint(coordinate, f.geometry));
  return { ...coordinate, courseId: data.courseId, hole: data.hole, source: data.source, license: data.license, label: hit ? `${hit.properties.assignment === 'context' ? 'Nearby mapped ' : 'Mapped '}${hit.properties.kind}` : 'Map-picked point', mappingAccuracy: data.demo ? 'synthetic' : 'unknown' };
}
export function tappedDistance(fix: Fix | null, target: MapTarget | null, data: HoleMapData | null, now = Date.now()): number | null {
  if (fixIssue(fix, now) || !fix || Math.abs(fix.latitude) > MERCATOR_LIMIT || !target || !displayReady(data) || target.courseId !== data.courseId || target.hole !== data.hole || target.source !== data.source || target.license !== data.license || !(mapReady(data) ? inHoleExtent(data, target) : (overviewContains(data, target) || onAerialSurface(data, target, target.surface)))) return null;
  const value = distanceMeters(fix, target);
  return value <= 2000 ? value : null;
}
