type ProjectablePoint = Readonly<Record<string, unknown>>;
type ProjectableChain = Readonly<{
  key: string;
  kind: string;
  points: readonly Readonly<{latitude: number; longitude: number}>[];
}>;

export type MemberCourseV2HoleSource = Readonly<{
  courseName: string;
  holeId: number | null;
  holeNumber: number;
  par: number | null;
  allocation: number | null;
  cardDistance: number | null;
  tee: ProjectablePoint | null;
  approach: ProjectablePoint | null;
  green: ProjectablePoint | null;
  chains: readonly ProjectableChain[];
}>;

const watchChainKinds = new Set([
  'HoleBoundry', 'GreenTrace', 'FairwayTrace', 'BunkerTrace',
  'WaterTrace', 'TeeboxTrace', 'CartpathTrace', 'WaterPath',
]);

/** Build the exact hole projection accepted by SoulGolfTransientModule's V2
 * sender. Keep the wire keys aligned with the native references allowlist. */
export function buildMemberCourseV2HoleProjection(
  view: MemberCourseV2HoleSource,
  teeName: string,
): Record<string, unknown> {
  const references: Record<string, ProjectablePoint> = {};
  if (view.tee) references.tee = view.tee;
  if (view.approach) references.approach = view.approach;
  if (view.green) references.green = view.green;

  return {
    courseName: view.courseName,
    teeName,
    holeId: view.holeId,
    holeNumber: view.holeNumber,
    par: view.par,
    handicap: view.allocation,
    publishedDistance: view.cardDistance,
    publishedUnit: 'provider-unconfirmed',
    references,
    chains: view.chains.filter(chain => watchChainKinds.has(chain.kind)).map(chain => ({
      key: chain.key,
      kind: chain.kind,
      points: chain.points.map(point => ({latitude: point.latitude, longitude: point.longitude})),
    })),
  };
}
