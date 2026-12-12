import type {CompleteHoleView,PointRole} from '../completeCourse/session';
import type {MapPoint} from './model';
import type {MapLabel} from './NativeSatelliteSurface';
export function holeMapLabels(hole:CompleteHoleView|null,ranges:readonly {role:PointRole;yards:number}[],preview:boolean,position:MapPoint|null=null):MapLabel[]{
 if(!hole)return[];const labels:MapLabel[]=[],get=(role:PointRole)=>ranges.find(r=>r.role===role)?.yards;
 const green=hole.targets.find(t=>t.role==='green-center')??hole.targets.find(t=>t.role==='green-reference')??hole.targets.find(t=>t.role==='green-front')??hole.targets.find(t=>t.role==='green-back');
 const hasMarkers=hole.targets.some(t=>['green-front','green-center','green-back'].includes(t.role));
 if(green)labels.push({key:'green',point:green.point,label:hasMarkers?'Green':'Green reference',rows:hasMarkers?[{label:'Back',yards:get('green-back')},{label:'Center',yards:get('green-center')},{label:'Front',yards:get('green-front')}]:[{label:'To',yards:get('green-reference')}]});
 const approach=hole.targets.find(t=>t.role==='approach')??hole.targets.find(t=>t.role==='approach-reference');if(approach)labels.push({key:'approach',point:approach.point,label:'Approach',rows:[{label:'To',yards:get(approach.role)}]});
 const remaining=get('green-center')??get('green-reference');if(!preview&&position&&remaining!==undefined&&Number.isFinite(remaining))labels.push({key:'golfer-remaining',point:position,label:'Your remaining distance',variant:'position',yards:remaining});
 return labels.map(label=>({...label,...(label.rows?{rows:label.rows.filter(r=>typeof r.yards==='number'&&Number.isFinite(r.yards))}:{})})).filter(label=>label.rows?label.rows.length>0:typeof label.yards==='number'&&Number.isFinite(label.yards));
}
