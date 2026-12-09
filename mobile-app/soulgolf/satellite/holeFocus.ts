import type { MapPoint } from './model';

// Project the touch onto the tee-to-green axis and keep it away from endpoint pins.
export function holeTarget(tee: MapPoint, green: MapPoint, point?: MapPoint): MapPoint {
  const scale = Math.cos(tee.latitude * Math.PI / 180);
  const x = (green.longitude - tee.longitude) * scale;
  const y = green.latitude - tee.latitude;
  const fraction = point
    ? Math.min(.93, Math.max(.07, ((point.longitude - tee.longitude) * scale * x +
        (point.latitude - tee.latitude) * y) / (x * x + y * y)))
    : .5;
  return { latitude: tee.latitude + y * fraction, longitude: tee.longitude + (green.longitude - tee.longitude) * fraction };
}

// A padded display envelope around the mapped playing surfaces, not a course boundary.
export function holeFocusOutline(points: readonly MapPoint[], tee: MapPoint, green: MapPoint, paddingMeters = 18) {
  const latitudePadding = paddingMeters / 111195;
  const longitudePadding = latitudePadding / Math.cos(tee.latitude * Math.PI / 180);
  const padded = [...points, tee, green].flatMap(point => Array.from({ length: 16 }, (_, i) => ({
    latitude: point.latitude + latitudePadding * Math.sin(i * Math.PI / 8),
    longitude: point.longitude + longitudePadding * Math.cos(i * Math.PI / 8),
  }))).sort((a, b) => a.longitude - b.longitude || a.latitude - b.latitude);
  const half = (ordered: MapPoint[]) => {
    const hull: MapPoint[] = [];
    for (const p of ordered) {
      while (hull.length >= 2) {
        const [a, b] = hull.slice(-2);
        const turn = (b.longitude - a.longitude) * (p.latitude - a.latitude) -
          (b.latitude - a.latitude) * (p.longitude - a.longitude);
        if (turn > 0) break;
        hull.pop();
      }
      hull.push(p);
    }
    return hull.slice(0, -1);
  };
  return [...half(padded), ...half(padded.reverse())];
}
