import type { Coordinate } from './types.ts';
import { validCoordinate } from './golf.ts';
export type Point = { x: number; y: number };
export type Camera = { center: Coordinate; zoom: number; width: number; height: number };
export const MERCATOR_LIMIT = 85.0511287798066;
export const MERCATOR_RADIUS = 6378137;
export const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
export const wrap = (n: number) => ((n % 1) + 1) % 1;
export function world(point: Coordinate): Point {
  if (!validCoordinate(point) || Math.abs(point.latitude) > MERCATOR_LIMIT) throw new Error('Coordinate is outside the supported Mercator map.');
  const sin = Math.sin(point.latitude * Math.PI / 180);
  return { x: (point.longitude + 180) / 360, y: .5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI) };
}
export function fromWorld(point: Point): Coordinate {
  if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) throw new Error('Invalid map projection.');
  return { longitude: wrap(point.x) * 360 - 180, latitude: Math.atan(Math.sinh(Math.PI * (1 - 2 * clamp(point.y, 0, 1)))) * 180 / Math.PI };
}
export const worldSize = (camera: Camera) => 256 * 2 ** camera.zoom;
export function project(camera: Camera, coordinate: Coordinate): Point {
  const c = world(camera.center), p = world(coordinate), size = worldSize(camera);
  const dx = p.x - c.x;
  return { x: camera.width / 2 + (dx - Math.round(dx)) * size, y: camera.height / 2 + (p.y - c.y) * size };
}
export function unproject(camera: Camera, point: Point): Coordinate {
  if (!Number.isFinite(camera.zoom) || camera.width <= 0 || camera.height <= 0) throw new Error('Map viewport unavailable.');
  const c = world(camera.center), size = worldSize(camera);
  return fromWorld({ x: c.x + (point.x - camera.width / 2) / size, y: c.y + (point.y - camera.height / 2) / size });
}
export function panCamera(camera: Camera, dx: number, dy: number): Camera {
  const c = world(camera.center), size = worldSize(camera);
  return { ...camera, center: fromWorld({ x: c.x - dx / size, y: c.y - dy / size }) };
}
export function zoomCamera(camera: Camera, zoom: number, anchor: Point = { x: camera.width / 2, y: camera.height / 2 }): Camera {
  const next = { ...camera, zoom: clamp(zoom, 10, 22) }, before = world(unproject(camera, anchor)), size = worldSize(next);
  return { ...next, center: fromWorld({ x: before.x - (anchor.x - camera.width / 2) / size, y: before.y - (anchor.y - camera.height / 2) / size }) };
}
export function pinchCamera(camera: Camera, startCenter: Point, currentCenter: Point, scale: number): Camera {
  const zoomed = zoomCamera(camera, camera.zoom + Math.log2(Math.max(.01, scale)), startCenter);
  return panCamera(zoomed, currentCenter.x - startCenter.x, currentCenter.y - startCenter.y);
}
export function fitCamera(coords: Coordinate[], width: number, height: number, padding = 42): Camera | null {
  if (!coords.length || width <= 0 || height <= 0) return null;
  const projected = coords.map(world), anchor = projected[0].x;
  const xs = projected.map(p => p.x - Math.round(p.x - anchor)), ys = projected.map(p => p.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const dx = Math.max(1e-7, maxX - minX), dy = Math.max(1e-7, maxY - minY);
  const zoom = clamp(Math.min(Math.log2(Math.max(1, width - padding * 2) / (256 * dx)), Math.log2(Math.max(1, height - padding * 2) / (256 * dy))), 10, 21);
  return { center: fromWorld({ x: (minX + maxX) / 2, y: (minY + maxY) / 2 }), zoom, width, height };
}
export function mercatorMeters(coordinate: Coordinate): Point {
  const p = world(coordinate), circumference = 2 * Math.PI * MERCATOR_RADIUS;
  return { x: (p.x - .5) * circumference, y: (.5 - p.y) * circumference };
}
export function fromMercatorMeters(point: Point): Coordinate {
  const circumference = 2 * Math.PI * MERCATOR_RADIUS;
  return fromWorld({ x: point.x / circumference + .5, y: .5 - point.y / circumference });
}
export function viewportExtent(camera: Camera) {
  const nw = mercatorMeters(unproject(camera, { x: 0, y: 0 })), se = mercatorMeters(unproject(camera, { x: camera.width, y: camera.height }));
  return { xmin: nw.x, ymin: se.y, xmax: se.x, ymax: nw.y };
}
