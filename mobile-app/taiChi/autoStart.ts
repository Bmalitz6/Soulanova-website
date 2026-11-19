import {createPlayback,type NativePlayback} from '../vendor/session4-tai-chi/app/tai-chi-v2/native-playback';
// One member action opens the accepted sequence and starts its opening bow.
// The protected resolver and core player retain all original authorization/lease checks.
export function createAutoStartPlayback(options:Parameters<typeof createPlayback>[0]):NativePlayback{
 const player=createPlayback(options);
 return{...player,async open(id){await player.open(id);if(!player.getSnapshot().error)await player.resume();},async openLesson(lesson){await player.openLesson(lesson);if(!player.getSnapshot().error)await player.resume();}};
}
