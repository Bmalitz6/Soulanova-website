import {createPlayback} from './nativeMemberPlayback';
import type {NativePlayback} from '../vendor/session4-tai-chi/app/tai-chi-v2/native-playback';
// One member action opens the accepted sequence and starts its opening bow.
// The protected resolver and core player retain all original authorization/lease checks.
export function createAutoStartPlayback(options:Parameters<typeof createPlayback>[0]):NativePlayback{
 return createPlayback({...options,autoPlayOnOpen:true});
}
