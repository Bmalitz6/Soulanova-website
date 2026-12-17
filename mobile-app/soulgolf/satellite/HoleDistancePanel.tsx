import React from 'react';
import {editorialFont} from '../canonical/src/components/ui';
import {ScrollView,Text,View} from 'react-native';
import type {CompleteHoleView,PointRole} from '../completeCourse/session';
import type {MapLabel} from './NativeSatelliteSurface';
import {golfPremium} from './premiumTheme';
const p={...golfPremium,forest:'#123D32',ivory:'#F8F5ED',goldBorder:'#C5A56870'};
export function holeDistanceRows(hole:CompleteHoleView|null,ranges:readonly{role:PointRole;yards:number;calculated?:boolean}[],hazards:readonly MapLabel[]){
 if(!hole)return[];const labels:Partial<Record<PointRole,string>>={'green-back':'Back Edge','green-center':'Green Center','green-front':'Front Edge','green-reference':'Green reference',approach:'Approach','approach-reference':'Approach ref'};
 const rows=[...ranges.flatMap(r=>labels[r.role]&&Number.isFinite(r.yards)?[{key:r.role,label:labels[r.role]!,yards:r.yards,center:r.role==='green-center',calculated:true}]:[]),...hazards.flatMap(h=>(h.rows??[]).filter(r=>typeof r.yards==='number'&&Number.isFinite(r.yards)).map(r=>({key:h.key+':'+r.label,label:[h.side,h.label,r.label==='Carry'?'carry':r.label==='Near'?'near':''].filter(Boolean).join(' '),yards:r.yards!,center:false,calculated:true})))];
 const hasCenter=rows.some(r=>r.key==='green-center'),rank:Record<string,number>={'green-back':0,'green-center':1,'green-front':2};
 return rows.filter(r=>!hasCenter||r.key!=='green-reference').sort((a,b)=>(rank[a.key]??3)-(rank[b.key]??3)||b.yards-a.yards);
}
export function holeDistancePanelWidth(windowWidth:number) {
 return Math.round(Math.min(88,windowWidth*.22));
}
type DistanceRow={key:string;label:string;yards:number;center:boolean;published?:boolean};
type DistanceMode='live'|'preview'|'unavailable'|'target'|'reference'|'live-reference'|'target-reference'|'published';
const headings:Record<DistanceMode,string>={
 live:'Live GPS · yd',preview:'Tee Preview · yd',unavailable:'Distances · yd',target:'From Target · yd',
 published:'Card · yd',reference:'Map est. · yd','live-reference':'GPS est. · yd','target-reference':'From ball · yd',
};
export function HoleDistancePanel({rows,width,mode='preview'}:{mode?:DistanceMode;rows:readonly DistanceRow[];width:number}){
 const approximate=mode==='reference'||mode==='live-reference'||mode==='target-reference';
 return <ScrollView testID="hole-distance-panel" accessibilityLabel={mode==='target'?'Distances from selected target in yards':'Available hole distances in yards'} style={{width,flexGrow:0,flexShrink:0,backgroundColor:p.ivory}} contentContainerStyle={{paddingBottom:12}} showsVerticalScrollIndicator><Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={.75} maxFontSizeMultiplier={1.3} style={{padding:5,fontSize:10,lineHeight:13,fontWeight:'600',color:p.forest}}>{headings[mode]}</Text>{rows.length?rows.map(r=><View key={r.key} style={{paddingVertical:5,paddingHorizontal:5,borderBottomWidth:1,borderBottomColor:p.goldBorder,backgroundColor:r.center?'#E7EDDF':'transparent'}}><Text maxFontSizeMultiplier={1.3} style={{fontSize:10,lineHeight:13,fontWeight:'400',color:r.center?p.forest:'#45564B'}}>{r.label}</Text><Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={.75} maxFontSizeMultiplier={1.5} accessibilityLabel={r.label+' '+Math.round(r.yards)+' yards, '+(mode==='published'||r.published?'published tee yardage':approximate?'estimated map distance':'calculated')} style={{fontFamily:editorialFont,fontSize:18,lineHeight:22,fontWeight:r.center?'600':'500',fontVariant:['tabular-nums'],color:r.center?p.forest:'#192E27'}}>{Math.round(r.yards)}</Text></View>):<Text maxFontSizeMultiplier={1.25} style={{padding:5,fontSize:10,lineHeight:14,color:p.forest}}>No yardage</Text>}</ScrollView>;
}
