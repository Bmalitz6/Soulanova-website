export type PingLifecycle = Readonly<{
  lastActivationCallbackAt: number | null;
  lastActivationCallbackState: string;
  lastActivationCallbackErrorCode: number | null;
  lastReachabilityCallbackAt: number | null;
  lastReachabilityCallbackReachable: boolean | null;
  lastPhonePingAt: number | null;
  lastPhonePingOutcome: string;
}>;

export type PhonePingState = Readonly<{
  supported: boolean;
  activationState: string;
  activated: boolean;
  paired: boolean;
  appInstalled: boolean;
  reachable: boolean;
  delegateOwned: boolean;
  applicationState: string;
  lifecycle: PingLifecycle;
}>;

export type WatchPingState = Readonly<{
  activationState: string;
  activated: boolean;
  companionAppInstalled: boolean;
  reachable: boolean;
  appForeground: string;
  delegateOwned: boolean;
  lastActivationCallbackState: string;
  lastActivationCallbackErrorCode: number | null;
  lastActivationCallbackAt: number | null;
  lastReachabilityCallbackAt: number | null;
  lastReachabilityCallbackReachable: boolean | null;
  lastPingReceivedAt: number | null;
}>;

export type SafeWatchConnectivityPing = Readonly<{
  ok: boolean;
  stage: string;
  reason: string;
  attempts: number;
  iphone: PhonePingState;
  watch?: WatchPingState;
  transportError?: Readonly<{domain:string;code:number;description:string}>;
}>;

const phoneKeys = new Set(['supported','activationState','activated','paired','appInstalled','reachable','delegateOwned','applicationState','lifecycle']);
const lifecycleKeys = new Set(['lastActivationCallbackAt','lastActivationCallbackState','lastActivationCallbackErrorCode','lastReachabilityCallbackAt','lastReachabilityCallbackReachable','lastPhonePingAt','lastPhonePingOutcome']);
const watchKeys = new Set(['activationState','activated','companionAppInstalled','reachable','appForeground','delegateOwned','lastActivationCallbackState','lastActivationCallbackErrorCode','lastActivationCallbackAt','lastReachabilityCallbackAt','lastReachabilityCallbackReachable','lastPingReceivedAt']);
const responseKeys = new Set(['ok','stage','reason','attempts','iphone','watch']);
const transportErrorKeys = new Set(['domain','code','description']);
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const only = (v: Record<string, unknown>, keys: Set<string>) => Object.keys(v).every(key => keys.has(key));
const bool = (v: unknown): v is boolean => typeof v === 'boolean';
const str = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 100;
const time = (v: unknown): v is number | null => v === null || (Number.isSafeInteger(v) && (v as number) >= 0);

/** Strictly keeps the ping display to transport state; rejects unknown fields. */
export function sanitizeWatchConnectivityPing(value: unknown): SafeWatchConnectivityPing | null {
  if (!record(value) || !only(value, new Set([...responseKeys,'transportError'])) || !bool(value.ok) || !str(value.stage) || !str(value.reason) ||
      !Number.isSafeInteger(value.attempts) || (value.attempts as number) < 1 || !record(value.iphone) || !only(value.iphone, phoneKeys)) return null;
  const phone = value.iphone;
  if (!bool(phone.supported) || !str(phone.activationState) || !bool(phone.activated) || !bool(phone.paired) ||
      !bool(phone.appInstalled) || !bool(phone.reachable) || !bool(phone.delegateOwned) || !str(phone.applicationState) ||
      !record(phone.lifecycle) || !only(phone.lifecycle, lifecycleKeys)) return null;
  const life = phone.lifecycle;
  if (!time(life.lastActivationCallbackAt) || !str(life.lastActivationCallbackState) ||
      !(life.lastActivationCallbackErrorCode === null || Number.isSafeInteger(life.lastActivationCallbackErrorCode)) ||
      !time(life.lastReachabilityCallbackAt) || !(life.lastReachabilityCallbackReachable === null || bool(life.lastReachabilityCallbackReachable)) ||
      !time(life.lastPhonePingAt) || !str(life.lastPhonePingOutcome)) return null;
  let watch: WatchPingState | undefined;
  if (value.watch !== undefined) {
    if (!record(value.watch) || !only(value.watch, watchKeys)) return null;
    const w = value.watch;
    if (!str(w.activationState) || !bool(w.activated) || !bool(w.companionAppInstalled) || !bool(w.reachable) ||
        !str(w.appForeground) || !bool(w.delegateOwned) || !str(w.lastActivationCallbackState) ||
        !(w.lastActivationCallbackErrorCode === undefined || w.lastActivationCallbackErrorCode === null || Number.isSafeInteger(w.lastActivationCallbackErrorCode)) ||
        !(w.lastActivationCallbackAt === undefined || time(w.lastActivationCallbackAt)) ||
        !(w.lastReachabilityCallbackAt === undefined || time(w.lastReachabilityCallbackAt)) ||
        !(w.lastReachabilityCallbackReachable === undefined || w.lastReachabilityCallbackReachable === null || bool(w.lastReachabilityCallbackReachable)) ||
        !time(w.lastPingReceivedAt)) return null;
    // Build 28 omits absent optional diagnostics in the WatchConnectivity
    // property-list reply. Normalize those omissions for the typed UI model.
    watch = {
      activationState:w.activationState as string,
      activated:w.activated as boolean,
      companionAppInstalled:w.companionAppInstalled as boolean,
      reachable:w.reachable as boolean,
      appForeground:w.appForeground as string,
      delegateOwned:w.delegateOwned as boolean,
      lastActivationCallbackState:w.lastActivationCallbackState as string,
      lastActivationCallbackErrorCode:(w.lastActivationCallbackErrorCode ?? null) as number | null,
      lastActivationCallbackAt:(w.lastActivationCallbackAt ?? null) as number | null,
      lastReachabilityCallbackAt:(w.lastReachabilityCallbackAt ?? null) as number | null,
      lastReachabilityCallbackReachable:(w.lastReachabilityCallbackReachable ?? null) as boolean | null,
      lastPingReceivedAt:w.lastPingReceivedAt as number | null,
    };
  }
  let transportError: SafeWatchConnectivityPing['transportError'];
  if (value.transportError !== undefined) {
    const error=value.transportError;
    if (!record(error)||!only(error,transportErrorKeys)||typeof error.domain!=='string'||!/^[A-Za-z0-9._-]{1,80}$/.test(error.domain)||!Number.isSafeInteger(error.code)||
        !str(error.description)||error.description.length>180||/[\r\n\u0000-\u001f]/.test(error.description)||
        /(?:https?:\/\/|\b[0-9a-f]{8}-[0-9a-f-]{27,}\b|\b[A-Za-z0-9+/_=-]{40,}\b)/i.test(error.description)) return null;
    transportError=error as NonNullable<SafeWatchConnectivityPing['transportError']>;
  }
  if (value.stage==='send-message' && !transportError) return null;
  if (transportError && value.stage!=='send-message') return null;
  if (value.ok && !watch) return null;
  return {ok:value.ok,stage:value.stage,reason:value.reason,attempts:value.attempts as number,
    iphone:phone as PhonePingState,...(watch ? {watch} : {}),...(transportError?{transportError}:{})};
}
