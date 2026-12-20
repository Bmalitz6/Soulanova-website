import {createPlayback} from './nativeMemberPlayback';
// One member action opens the accepted sequence and starts its opening bow.
// The protected resolver and core player retain all original authorization/lease checks.
export function createAutoStartPlayback(options:Parameters<typeof createPlayback>[0]){
 return createPlayback({...options,autoPlayOnOpen:true});
}
