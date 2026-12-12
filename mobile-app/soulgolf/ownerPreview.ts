import { createGolfAuthBoundary } from './integration';
import type { CheckpointAuthClient } from './hostCheckpoint';
export interface GolfOwnerContext { development: boolean; enabled: boolean; ownerId: string | null; projectUrl: string | null; developmentProjectRef: string | null; memberId: string | null; anonymous: boolean; revision: number }
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function isGolfDevelopmentProject(url: string | null, expectedRef: string | null) {
  if (!url || !expectedRef || !/^[a-z0-9]{20}$/.test(expectedRef) || expectedRef === 'dscbavbnlubfmfhudqwy') return false;
  try { const parsed = new URL(url); return parsed.protocol === 'https:' && parsed.hostname === expectedRef + '.supabase.co' && !parsed.username && !parsed.password && !parsed.port && parsed.pathname === '/' && !parsed.search && !parsed.hash; } catch { return false; }
}
export function canOpenGolfOwnerPreview(context: GolfOwnerContext) {
  return context.development && context.enabled && isGolfDevelopmentProject(context.projectUrl, context.developmentProjectRef) && !context.anonymous && !!context.memberId && !!context.ownerId && uuid.test(context.ownerId) && uuid.test(context.memberId) && context.ownerId.toLowerCase() === context.memberId.toLowerCase();
}
/** Normal Development customer access is account-scoped, not tied to the field owner's UUID. */
export function canOpenGolfDevelopmentMember(context: GolfOwnerContext) {
  return context.development && context.enabled && isGolfDevelopmentProject(context.projectUrl, context.developmentProjectRef) && !context.anonymous && !!context.memberId && uuid.test(context.memberId);
}
export async function requestGolfDevelopmentMemberEntry(client: CheckpointAuthClient | null, current: () => GolfOwnerContext, onOpen: () => void): Promise<boolean> {
  const start = current();
  if (!client || !canOpenGolfDevelopmentMember(start) || !start.memberId) return false;
  const stillCurrent = () => { const next = current(); return next.revision === start.revision && next.memberId === start.memberId && canOpenGolfDevelopmentMember(next); };
  const auth = createGolfAuthBoundary(client.auth, start.memberId, stillCurrent);
  try { await auth.verify(); if (!stillCurrent()) return false; onOpen(); return true; } catch { return false; } finally { auth.invalidate(); }
}
export async function requestGolfOwnerEntry(client: CheckpointAuthClient | null, current: () => GolfOwnerContext, onOpen: () => void): Promise<boolean> {
  const start = current();
  if (!client || !canOpenGolfOwnerPreview(start) || !start.memberId) return false;
  const stillCurrent = () => { const next = current(); return next.revision === start.revision && next.memberId === start.memberId && canOpenGolfOwnerPreview(next); };
  const auth = createGolfAuthBoundary(client.auth, start.memberId, stillCurrent);
  try { await auth.verify(); if (!stillCurrent()) return false; onOpen(); return true; } catch { return false; } finally { auth.invalidate(); }
}
