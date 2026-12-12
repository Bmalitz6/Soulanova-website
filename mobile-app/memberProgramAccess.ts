export type MemberProgramScreen =
  | 'walk' | 'fuel' | 'meditation' | 'taichi' | 'strength' | 'stretching'
  | 'chairYoga' | 'yogaDiscovery' | 'yogaSelection' | 'golf' | 'golfDiagnostics';

const PROGRAM_NAMES: Readonly<Record<MemberProgramScreen, string>> = Object.freeze({
  walk: 'SoulWalk',
  fuel: 'SoulFuel',
  meditation: 'Meditation',
  taichi: 'Tai Chi',
  strength: 'SoulStrength',
  stretching: 'SoulStretch',
  chairYoga: 'Yoga',
  yogaDiscovery: 'Yoga',
  yogaSelection: 'Yoga',
  golf: 'SoulGolf',
  golfDiagnostics: 'SoulGolf',
});

export function protectedProgramForScreen(screen: string): string | null {
  return Object.prototype.hasOwnProperty.call(PROGRAM_NAMES, screen)
    ? PROGRAM_NAMES[screen as MemberProgramScreen]
    : null;
}

export function hasAuthenticatedMember(input: {
  clientConfigured: boolean;
  memberId: string | null | undefined;
  anonymous: boolean;
}): boolean {
  return input.clientConfigured && typeof input.memberId === 'string' && input.memberId.length > 0 && !input.anonymous;
}

export type AllAccessDecision =
  | { status: 'active'; accessUntil: string | null }
  | { status: 'inactive' }
  | { status: 'invalid' };

/** Parse the server-derived membership RPC response. Never trust a client-supplied
 * member id or an unverified JWT claim as proof of membership. */
export function parseAllAccessDecision(value: unknown, expectedMemberId: string): AllAccessDecision {
  const row = Array.isArray(value) ? value.length === 1 ? value[0] : null : value;
  if (!row || typeof row !== 'object') return { status: 'invalid' };
  const candidate = row as Record<string, unknown>;
  if (candidate.schemaVersion !== 1 || candidate.memberId !== expectedMemberId || candidate.entitlementKey !== 'soulanova_all_access' || typeof candidate.active !== 'boolean') {
    return { status: 'invalid' };
  }
  if (candidate.accessUntil !== null && (typeof candidate.accessUntil !== 'string' || !Number.isFinite(Date.parse(candidate.accessUntil)))) {
    return { status: 'invalid' };
  }
  return candidate.active
    ? { status: 'active', accessUntil: candidate.accessUntil as string | null }
    : { status: 'inactive' };
}
