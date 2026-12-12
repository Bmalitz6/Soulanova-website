import type {MapPoint} from '../satellite/model';
import {validTouchPoint} from './model';
// An adjustable aiming point on the start-to-green line, not a claimed landing area or source feature.
export function defaultShotTarget(start:MapPoint|null,green:MapPoint|null):MapPoint|null{if(!validTouchPoint(start)||!validTouchPoint(green))return null;return{latitude:(start.latitude+green.latitude)/2,longitude:(start.longitude+green.longitude)/2};}
