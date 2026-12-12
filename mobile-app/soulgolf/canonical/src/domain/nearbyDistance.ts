import {distanceMeters,validCoordinate} from './golf';
import type {Coordinate,Fix} from './types';

export function validNearbyFix(fix:Fix|null|undefined,now=Date.now()):fix is Fix{
 return !!fix&&validCoordinate(fix)&&fix.mocked!==true&&Number.isFinite(fix.timestamp)&&fix.timestamp<=now+2_000&&now-fix.timestamp<=30_000&&typeof fix.accuracy==='number'&&Number.isFinite(fix.accuracy)&&fix.accuracy>=0&&fix.accuracy<=200;
}
export function nearbyOriginChanged(origin:Coordinate|undefined,fix:Fix|null|undefined,now=Date.now(),thresholdMeters=15):fix is Fix{
 return validNearbyFix(fix,now)&&(!origin||distanceMeters(origin,fix)>=thresholdMeters);
}
