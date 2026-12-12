import type { createGolfAuthBoundary } from './integration';
/** Route-neutral extension: host supplies its accepted navigator, not a second router. */
export function createOwnerGolfRoute(options: {
  auth: ReturnType<typeof createGolfAuthBoundary>;
  enabled: () => boolean;
  ownerMemberId: () => string | null;
  currentMemberId: () => string | null;
  onOpen: () => void;
  onBack: () => void;
}) {
  let revision = 0, disposed = false, opened = false;
  const allowed = () => { const owner = options.ownerMemberId(); return options.enabled() && !!owner && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(owner) && owner === options.currentMemberId() && options.auth.isCurrent(); };
  const unsubscribe = options.auth.onInvalidate(() => { revision++; if (opened) { opened = false; options.onBack(); } });
  return {
    async open() { const request = ++revision; if (disposed || !allowed()) return false; try { await options.auth.verify(); if (disposed || request !== revision || !allowed()) return false; options.onOpen(); opened = true; return true; } catch { return false; } },
    back() { revision++; opened = false; options.onBack(); },
    dispose() { if (disposed) return; disposed = true; revision++; unsubscribe(); },
  };
}
