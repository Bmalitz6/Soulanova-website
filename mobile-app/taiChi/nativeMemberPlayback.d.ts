import type {createPlayback as reviewedCreatePlayback,NativePlayback} from '../vendor/session4-tai-chi/app/tai-chi-v2/native-playback';
import type {TaiChiAsset} from '../vendor/session4-tai-chi/app/tai-chi-v2/protected-session';

export type NarratedAssets=Readonly<Record<string,TaiChiAsset & {durationSeconds:number}>>;
type Options=Parameters<typeof reviewedCreatePlayback>[0] & {mediaOrigin?:string;narratedAssets?:NarratedAssets};

export function createPlayback(options:Options):NativePlayback & {videoEnded():Promise<void>};
