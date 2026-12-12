// Only the separately attributed OpenStreetMap layer is passed to Garmin.
// The licensed course packet, scorecard and GPS references stay on their
// existing delivery paths.
type Point = Readonly<{ latitude: number; longitude: number }>;
type PublicLayer = Readonly<{
  courseId: string;
  scope: string;
  holeNumber?: number;
  expiresAt: number;
  attribution: string;
  shapes: readonly Readonly<{ kind: string; closed: boolean; points: readonly Point[] }>[];
}>;

export function garminHoleMapPayload(
  layer: PublicLayer | undefined,
  selection: Readonly<{ courseId: string; holeNumber: number }>,
  now = Date.now(),
) {
  if (!layer || !selection || !Number.isFinite(now) ||
      typeof selection.courseId !== 'string' || !selection.courseId ||
      !Number.isInteger(selection.holeNumber) || selection.holeNumber < 1 || selection.holeNumber > 18 ||
      layer.courseId !== selection.courseId || layer.scope !== 'active-hole' ||
      layer.holeNumber !== selection.holeNumber ||
      !Number.isFinite(layer.expiresAt) || layer.expiresAt <= now ||
      typeof layer.attribution !== 'string' ||
      !layer.attribution.includes('OpenStreetMap contributors') || !layer.attribution.includes('ODbL') ||
      !Array.isArray(layer.shapes)) return null;

  for (const kind of ['hole', 'fairway', 'green']) {
    for (const shape of layer.shapes) {
      if (shape.kind !== kind || !Array.isArray(shape.points) ||
          shape.points.length < (shape.closed ? 4 : 2) || shape.points.length > 4096) continue;

      const points: readonly Point[] = shape.points;
      if (!points.every(point => point && Number.isFinite(point.latitude) &&
          Number.isFinite(point.longitude) && Math.abs(point.latitude) <= 90 &&
          Math.abs(point.longitude) <= 180)) continue;

      const west = Math.min(...points.map(point => point.longitude));
      const east = Math.max(...points.map(point => point.longitude));
      const south = Math.min(...points.map(point => point.latitude));
      const north = Math.max(...points.map(point => point.latitude));
      const latitudeScale = Math.cos(((south + north) / 2) * Math.PI / 180);
      const width = (east - west) * latitudeScale;
      const height = north - south;
      const span = Math.max(width, height);
      if (span <= 0 || span > 0.1) continue;

      const count = Math.min(48, points.length);
      const outline = Array.from({ length: count }, (_, index) => {
        const point = points[Math.round(index * (points.length - 1) / (count - 1))];
        return [
          Math.round(50 + 100 * ((point.longitude - west) * latitudeScale - width / 2) / span),
          Math.round(50 + 100 * (north - point.latitude - height / 2) / span),
        ];
      });
      if (new Set(outline.map(point => point.join(','))).size < (shape.closed ? 3 : 2)) continue;

      const expiresAt = Math.min(Math.floor(layer.expiresAt / 1000), Math.floor(now / 1000) + 21600);
      if (expiresAt <= Math.floor(now / 1000)) return null;
      return { v: 1, action: 'show', hole: selection.holeNumber, expiresAt, outline, closed: shape.closed === true };
    }
  }
  return null;
}
