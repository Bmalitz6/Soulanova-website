import {canOpenGolfOwnerPreview} from './ownerPreview';
import type {GolfOwnerContext} from './ownerPreview';
export function canOpenGolfDevelopment(context:GolfOwnerContext|undefined,buildDevelopment:boolean,setupEnabled:boolean){
 return buildDevelopment===true&&setupEnabled===true&&!!context&&canOpenGolfOwnerPreview(context);
}
