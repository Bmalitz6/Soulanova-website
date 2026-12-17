import type {createPlayback as reviewedCreatePlayback,NativePlayback} from '../vendor/session4-tai-chi/app/tai-chi-v2/native-playback';

type Options=Parameters<typeof reviewedCreatePlayback>[0] & {mediaOrigin?:string};

export function createPlayback(options:Options):NativePlayback;
