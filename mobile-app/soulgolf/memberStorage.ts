// Integration seam only: not mounted, not cloud storage, no automatic migration.
// Member namespaces provide app isolation, not encryption against access to the device.
export interface GolfStorage { getItem(key: string): Promise<string | null>; setItem(key: string, value: string): Promise<void> }
export interface VerifiedGolfMember { id: string; is_anonymous?: boolean }
export const LEGACY_GOLF_KEYS = ['@soulgolf-build1/local-demo/v1', '@soulgolf-build1/course-library-index/v1'] as const;
export function createSoulGolfMemberStorage(storage: GolfStorage, options: {
  memberId: string;
  verifyMember: () => Promise<VerifiedGolfMember | null>;
  isCurrent: () => boolean;
}) {
  const { memberId, verifyMember, isCurrent } = options;
  if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(memberId)) throw Error('A verified member is required.');
  let invalid = false;
  let pending: Promise<void> = Promise.resolve();
  async function owner() {
    if (invalid || !isCurrent()) throw Error('Member changed. Reopen SoulGolf.');
    const member = await verifyMember();
    if (invalid || !isCurrent() || !member || member.is_anonymous || member.id !== memberId) throw Error('Member verification failed.');
  }
  function key(original: string) {
    if (!(LEGACY_GOLF_KEYS as readonly string[]).includes(original)) throw Error('Unsupported SoulGolf storage key.');
    return `@soulanova/soulgolf/beta/v1/${memberId}/${encodeURIComponent(original)}`;
  }
  return {
    async getItem(original: string) {
      const scoped = key(original);
      await pending.catch(() => {});
      await owner();
      const value = await storage.getItem(scoped);
      await owner();
      return value;
    },
    setItem(original: string, value: string) {
      const scoped = key(original);
      if (typeof value !== 'string' || value.length > 1024 * 1024) return Promise.reject(Error('SoulGolf data is invalid or too large.'));
      const write = pending.catch(() => {}).then(async () => {
        await owner();
        await storage.setItem(scoped, value);
        await owner();
        const saved = await storage.getItem(scoped);
        await owner();
        if (saved !== value) throw Error('SoulGolf persistence was not confirmed.');
      });
      pending = write;
      return write;
    },
    invalidate() { invalid = true; },
  };
}
