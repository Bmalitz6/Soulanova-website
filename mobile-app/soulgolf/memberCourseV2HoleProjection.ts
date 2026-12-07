type ProjectablePoint = Readonly<Record<string, unknown>>;
type ProjectableChain = Readonly<{
  key: string;
  kind: string;
  points: readonly Readonly<{latitude: number; longitude: number}>[];
}>;

export type MemberCourseV2HoleSource = Readonly<{
  publicId?: string;
  courseId?: string | number | null;
  teeId?: string | number | null;
  courseName: string;
  holeId: number | null;
  holeNumber: number;
  displayUntil?: number;
  teeChoices?: readonly Readonly<{id: string | number; name: string}>[];
  par: number | null;
  allocation: number | null;
  cardDistance: number | null;
  tee: ProjectablePoint | null;
  approach: ProjectablePoint | null;
  green: ProjectablePoint | null;
  chains: readonly ProjectableChain[];
}>;

export type MemberCourseV2Selection = Readonly<{
  publicId: string;
  courseId: string;
  teeId: string;
  holeNumber: number;
}>;

/** Keep preparation fail-closed while allowing the restored course map to publish. */
export function memberCourseV2HoleFailure(
  view: MemberCourseV2HoleSource | null,
  selection: MemberCourseV2Selection,
  now: number,
): string | null {
  if (!view) return 'hole_view_not_ready';
  if (view.publicId !== selection.publicId) return 'hole_public_id_mismatch';
  if (String(view.courseId) !== selection.courseId) return 'hole_course_id_mismatch';
  if (String(view.teeId) !== selection.teeId) return 'hole_tee_id_mismatch';
  if (view.holeNumber !== selection.holeNumber) return 'hole_number_mismatch';
  if (!Number.isSafeInteger(view.holeId) || view.holeId === null) return 'hole_id_invalid';
  if (!Number.isFinite(view.displayUntil) || view.displayUntil! <= now) return 'course_data_expired';
  if (!view.teeChoices?.some(choice => String(choice.id) === selection.teeId && !!choice.name)) {
    return 'selected_tee_card_missing';
  }
  return null;
}

/** Poll only local map state; never performs authorization, acquisition, or transport. */
export async function waitForMemberCourseV2Hole(
  read: () => MemberCourseV2HoleSource | null,
  selection: MemberCourseV2Selection,
  isCurrent: () => boolean,
  now: () => number = Date.now,
  pause: (ms: number) => Promise<void> = ms => new Promise(resolve => setTimeout(resolve, ms)),
): Promise<{view: MemberCourseV2HoleSource; teeName: string; expiresAt: number} | {reason: string}> {
  let reason = 'hole_view_not_ready';
  for (let attempt = 0; attempt < 9; attempt += 1) {
    if (!isCurrent()) return {reason: 'round_or_member_changed'};
    let view: MemberCourseV2HoleSource | null = null;
    try { view = read(); } catch { /* A changing map is treated as not ready. */ }
    reason = memberCourseV2HoleFailure(view, selection, now()) ?? '';
    if (view && !reason) {
      const teeName = view.teeChoices?.find(choice => String(choice.id) === selection.teeId)?.name;
      if (teeName) return {view, teeName, expiresAt: view.displayUntil!};
      reason = 'selected_tee_card_missing';
    }
    if (attempt < 8) await pause(125);
  }
  return {reason: reason || 'hole_view_not_ready'};
}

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
  // Native validates these role names against the signed source record.
  // Keep the wire contract explicit instead of leaking the shorter in-memory
  // CompleteCourseSession field names.
  if (view.tee) references['tee-reference'] = view.tee;
  if (view.approach) references['approach-reference'] = view.approach;
  if (view.green) references['green-reference'] = view.green;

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
