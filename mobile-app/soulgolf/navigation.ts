import type { createGolfAuthBoundary, createGolfGPSAdapter } from './integration';
import type { createGolfPermissionAdapter } from './permissions';
export type GolfView = 'entry' | 'nearby' | 'courses' | 'course' | 'bag' | 'gps' | 'tee-times' | 'home' | 'development' | 'rounds' | 'stats' | 'new-round';
export type SyntheticCourseChoice = Readonly<{ id: string; name: string; source: 'synthetic'; expiresAt: number }>;
export type GolfNavigationSnapshot = Readonly<{ view: GolfView; memberReady: boolean; busy: boolean; selected: SyntheticCourseChoice | null; message: string }>;
export function createGolfNavigation(options: {
  auth: ReturnType<typeof createGolfAuthBoundary>;
  gps: Pick<ReturnType<typeof createGolfGPSAdapter>, 'visibility' | 'enable' | 'stop' | 'dispose'>;
  permission: ReturnType<typeof createGolfPermissionAdapter>;
  privateBetaEnabled: () => boolean;
  developmentEnabled?: () => boolean;
  newRoundEnabled?: () => boolean;
  resetCanonicalState: () => void;
  onExit: () => void;
  now?: () => number;
  initialView?: 'courses' | 'home' | 'development';
}) {
  const now = options.now ?? Date.now;
  let state: GolfNavigationSnapshot = Object.freeze({ view: 'entry', memberReady: false, busy: false, selected: null, message: '' });
  let stack: GolfView[] = ['entry'], revision = 0, disposed = false, focused = false, foreground = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const listeners = new Set<() => void>();
  function update(patch: Partial<GolfNavigationSnapshot>) { state = Object.freeze({ ...state, ...patch }); for (const listener of listeners) listener(); }
  function cancelExpiry() { clearTimeout(timer); timer = undefined; }
  function reset(message: string) { revision++; cancelExpiry(); stack = ['entry']; options.gps.stop(); options.resetCanonicalState(); update({ view: 'entry', selected: null, memberReady: false, busy: false, message }); }
  const unsubscribe = options.auth.onInvalidate(() => reset('Sign in again to reopen SoulGolf Beta.'));
  const visible = () => options.gps.visibility({ focused: focused && state.view === 'gps' && options.privateBetaEnabled(), foreground });
  async function verified(request: number) {
    if (disposed || !options.privateBetaEnabled()) throw Error('Private Beta unavailable.');
    await options.auth.verify();
    if (disposed || request !== revision || !options.auth.isCurrent() || !options.privateBetaEnabled()) throw Error('Member or request changed.');
  }
  async function run(work: () => Promise<void>) {
    const request = ++revision;
    update({ busy: true, message: '' });
    try { await verified(request); if (request !== revision || disposed || !options.auth.isCurrent() || !options.privateBetaEnabled()) return false; await work(); if (request === revision) update({ memberReady: true }); return request === revision; }
    catch { if (request === revision) { if (!options.auth.isCurrent() || !options.privateBetaEnabled()) reset('Private Beta or member verification unavailable.'); else update({ message: 'Selection or action unavailable. Review the input or permission and retry.' }); } return false; }
    finally { if (request === revision) update({ busy: false }); }
  }
  function expire() {
    if (!state.selected) return;
    if (now() < state.selected.expiresAt) { timer = setTimeout(expire, state.selected.expiresAt - now()); return; }
    revision++; cancelExpiry(); options.gps.stop(); options.resetCanonicalState(); stack = options.initialView === 'courses' ? ['courses'] : [options.initialView ?? 'entry', 'courses'];
    update({ view: 'courses', selected: null, busy: false, message: 'DEMO selection expired. Choose a current synthetic course; no download was made.' });
  }
  return {
    getSnapshot: () => state,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    verify() { return run(async () => { if(options.initialView && state.view === 'entry'){stack=[options.initialView];update({view:options.initialView});await visible();} }); },
    open(view: Exclude<GolfView, 'entry' | 'course'>) { return run(async () => { if(view==='new-round'&&options.newRoundEnabled?.()!==true)throw Error('New Round unavailable.'); if(view==='development'&&options.developmentEnabled?.()!==true)throw Error('Development tools unavailable.'); if (!['nearby','courses', 'bag', 'gps', 'tee-times','home','development','rounds','stats','new-round'].includes(view)) throw Error('Unsupported destination.'); if(options.initialView)stack=view===options.initialView?[options.initialView]:[options.initialView,view];else if (state.view !== view) stack.push(view); update({ view }); await visible(); }); },
    selectCourse(choice: SyntheticCourseChoice) {
      return run(async () => {
        if (state.view !== 'courses' || choice.source !== 'synthetic' || !/^DEMO-[A-Za-z0-9-]{1,80}$/.test(choice.id) || !choice.name.trim() || choice.name.length > 120 || !Number.isFinite(choice.expiresAt) || choice.expiresAt <= now() || choice.expiresAt - now() > 600000) throw Error('Only current bounded synthetic selections are enabled.');
        const selected = Object.freeze({ id: choice.id, name: choice.name, source: 'synthetic' as const, expiresAt: choice.expiresAt });
        cancelExpiry(); stack.push('course'); update({ view: 'course', selected }); timer = setTimeout(expire, selected.expiresAt - now()); await visible();
      });
    },
    back() { if (disposed) return; revision++; if (stack.length === 1) { options.gps.stop(); update({ busy: false }); options.onExit(); return; } stack.pop(); update({ view: stack[stack.length - 1], busy: false }); void visible().catch(() => reset('Location could not resume.')); },
    async visibility(next: { focused: boolean; foreground: boolean }) { focused = next.focused; foreground = next.foreground; if (!options.privateBetaEnabled()) { reset('Private Beta unavailable.'); return; } if (state.selected && now() >= state.selected.expiresAt) expire(); await visible(); },
    enableGPS() { return run(async () => { if (state.view !== 'gps' || !focused || !foreground) throw Error('Open foreground GPS first.'); const activeRequest = revision; const granted = await options.permission.request(); if (activeRequest !== revision || !focused || !foreground || !options.privateBetaEnabled() || !options.auth.isCurrent()) throw Error('Member changed.'); if (!granted) { update({ message: 'Location is unavailable. Review permission or device settings.' }); return; } await options.gps.enable(); }); },
    dispose() { if (disposed) return; disposed = true; unsubscribe(); revision++; cancelExpiry(); options.permission.dispose(); options.gps.dispose(); options.resetCanonicalState(); update({ view: 'entry', selected: null, busy: false, memberReady: false, message: '' }); listeners.clear(); },
  };
}
