export type StretchHistoryItem = { routineId: string; title: string; completedAt: string; movementCount: number; completionId?: string };
type Storage = { getItem(key: string): Promise<string | null>; setItem(key: string, value: string): Promise<void> };
const queues = new WeakMap<Storage, Map<string, Promise<unknown>>>();

export async function loadStretchHistory(storage: Storage, key: string): Promise<StretchHistoryItem[]> {
  const raw = await storage.getItem(key);
  if (raw === null) return [];
  const value: unknown = JSON.parse(raw);
  if (!Array.isArray(value) || !value.every(item => item && typeof item === 'object'
    && typeof item.routineId === 'string' && typeof item.title === 'string'
    && typeof item.completedAt === 'string' && Number.isFinite(Date.parse(item.completedAt))
    && Number.isInteger(item.movementCount) && item.movementCount > 0
    && (item.completionId === undefined || typeof item.completionId === 'string'))) {
    throw new Error('Saved stretching history could not be read; it was not changed.');
  }
  return value;
}

/** Always reread storage inside a per-member serialized write. Never use an
 * empty UI fallback after a failed/late read, or invent IDs for legacy entries. */
export function appendStretchCompletion(storage: Storage, key: string, record: StretchHistoryItem & { completionId: string }): Promise<StretchHistoryItem[]> {
  let byKey = queues.get(storage);
  if (!byKey) { byKey = new Map(); queues.set(storage, byKey); }
  const previous = byKey.get(key) ?? Promise.resolve();
  const current = previous.catch(() => undefined).then(async () => {
    const existing = await loadStretchHistory(storage, key);
    if (existing.some(item => item.completionId === record.completionId)) return existing;
    const next = [record, ...existing].slice(0, 100);
    await storage.setItem(key, JSON.stringify(next));
    return next;
  });
  byKey.set(key, current);
  void current.finally(() => { if (byKey.get(key) === current) byKey.delete(key); }).catch(() => undefined);
  return current;
}
