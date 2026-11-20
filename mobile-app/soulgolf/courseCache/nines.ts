import {ownerReviewedPairDistance} from '../presentation/scorecardUnitReview';
import {composeExplicitNineSelections} from './explicitNine.mjs';
import type {NormalizedCompleteCourse} from '../completeCourse/associationV2/complete-course-normalize.mjs';
import type {SourceId} from '../completeCourse/session';
type NormalizedTeeCard=NormalizedCompleteCourse['teeCards'][number];
export type NineSelection={frontTeeId?:SourceId;backTeeId?:SourceId};
export type NineChoice={id:SourceId;name:string;rating:number|null;slope:number|null;distance:number|null};
export type UnifiedTeeChoice={id:SourceId;name:string;frontTeeId:SourceId;backTeeId:SourceId;method:'explicit-provider-ids'|'application-paired-provider-classifications'|'member-pair-preference'|'member-color-choice';distance:number|null;unit:'yards'|'meters'|'provider-unconfirmed'};
export type NineView={schemaVersion:'soulgolf.round-nines.v1';pairs?:readonly UnifiedTeeChoice[];front:readonly NineChoice[];back:readonly NineChoice[];full:readonly NineChoice[];fullTeeId?:SourceId;selected:NineSelection;complete:boolean;provenance:'provider-explicit-ids'|'member-choice'};
export function nineSide(card:NormalizedTeeCard):'front'|'back'|null{
 const exact=(start:number)=>card.declaredRows===9&&card.holes.length===9&&new Set(card.holes.map(h=>h.holeId)).size===9&&Array.from({length:9},(_,i)=>start+i).every(n=>card.holes.filter(h=>h.canonicalHoleNumber===n).length===1);
 return exact(1)?'front':exact(10)?'back':null;
}
export function fullTee(card:NormalizedTeeCard){return card.declaredRows===18&&card.holes.length===18&&new Set(card.holes.map(h=>h.holeId)).size===18&&Array.from({length:18},(_,i)=>i+1).every(n=>card.holes.filter(h=>h.canonicalHoleNumber===n).length===1);}
export function validNinePair(n:NormalizedCompleteCourse,courseId:SourceId,choice:NineSelection){
 if(choice.frontTeeId===undefined||choice.backTeeId===undefined)return false;
 try{composeExplicitNineSelections(n,{courseId,frontTeeId:choice.frontTeeId,backTeeId:choice.backTeeId});return true;}catch{return false;}
}
export function providerNines(n:NormalizedCompleteCourse,courseId:SourceId):NineSelection|null{
 if(n.providerFrontTeeId===null||n.providerBackTeeId===null)return null;
 const choice={frontTeeId:n.providerFrontTeeId,backTeeId:n.providerBackTeeId};return validNinePair(n,courseId,choice)?choice:null;
}
// Member-selected 18-hole projection, not a fabricated provider-certified family or combined rating.
export function unifiedTeeChoices(n:NormalizedCompleteCourse,courseId:SourceId,originalFetchedAt?:number):UnifiedTeeChoice[]{
 const cards=n.teeCards.filter(c=>c.courseId===courseId);
 const meaningful=(v:string|null)=>typeof v==='string'&&v.length>0&&v.trim()===v&&!/^(unknown|unspecified|none|null|default|n\/a)$/i.test(v);
 const signature=(c:NormalizedTeeCard)=>meaningful(c.teeColorType)?c.teeColorType:null;
 const pairs:UnifiedTeeChoice[]=[];
 for(const f of cards.filter(c=>nineSide(c)==='front')){
  const key=signature(f);if(!key||cards.some(c=>fullTee(c)&&signature(c)===key))continue;const fronts=cards.filter(c=>nineSide(c)==='front'&&signature(c)===key),backs=cards.filter(c=>nineSide(c)==='back'&&signature(c)===key);if(fronts.length!==1||backs.length!==1||!validNinePair(n,courseId,{frontTeeId:f.teeId,backTeeId:backs[0].teeId}))continue;
  const b=backs[0];if((['teeType'] as const).some(k=>meaningful(f[k])&&meaningful(b[k])&&f[k]!==b[k]))continue;if(meaningful(f.courseTeeType)&&f.courseTeeType!=='FrontNine'||meaningful(b.courseTeeType)&&b.courseTeeType!=='BackNine')continue;const completeMetadata=f.courseTeeType==='FrontNine'&&b.courseTeeType==='BackNine'&&(['teeType'] as const).every(k=>meaningful(f[k])&&meaningful(b[k])&&f[k]===b[k]);const rootIds=n.holes.filter(h=>h.holeNumber!==null&&h.holeNumber>=1&&h.holeNumber<=18).map(h=>h.holeId),pairIds=[...f.holes,...b.holes].map(h=>h.holeId);if(rootIds.length!==18||new Set(rootIds).size!==18||pairIds.some(id=>!rootIds.includes(id)))continue;const ownerDistance=ownerReviewedPairDistance(n,f,b,originalFetchedAt),unit=ownerDistance!==null?'yards' as const:n.scorecardUnit.unit,distances=[...f.holes,...b.holes].map(h=>h.facts.publishedDistance);
  const distance=ownerDistance??(unit!=='provider-unconfirmed'&&distances.length===18&&distances.every(d=>d?.unit===unit&&!!d.evidenceRef&&Number.isFinite(d.value)&&d.value>0)?distances.reduce((v,d)=>v+d!.value,0):null);
  pairs.push({id:f.teeId,name:f.teeColorType!,frontTeeId:f.teeId,backTeeId:b.teeId,method:completeMetadata?'application-paired-provider-classifications':'member-color-choice',distance,unit});
 }
 const explicit=providerNines(n,courseId);if(explicit&&!pairs.some(p=>p.frontTeeId===explicit.frontTeeId&&p.backTeeId===explicit.backTeeId)){const f=cards.find(c=>c.teeId===explicit.frontTeeId)!;pairs.push({id:f.teeId,name:f.teeName??'Selected tee',frontTeeId:explicit.frontTeeId!,backTeeId:explicit.backTeeId!,method:'explicit-provider-ids',distance:null,unit:n.scorecardUnit.unit});}
 return pairs;
}
export function describeNines(n:NormalizedCompleteCourse,courseId:SourceId|undefined,selected:NineSelection,provenance:NineView['provenance'],originalFetchedAt?:number):NineView|null{
 if(courseId===undefined)return null;const cards=n.teeCards.filter(c=>c.courseId===courseId),front=cards.filter(c=>cards.filter(t=>t.teeId===c.teeId).length===1&&nineSide(c)==='front'),back=cards.filter(c=>cards.filter(t=>t.teeId===c.teeId).length===1&&nineSide(c)==='back');if(!front.length||!back.length)return null;
 const pairs=unifiedTeeChoices(n,courseId,originalFetchedAt);
 if(provenance==='member-choice'&&validNinePair(n,courseId,selected)&&!pairs.some(p=>p.frontTeeId===selected.frontTeeId&&p.backTeeId===selected.backTeeId)){
  const f=cards.find(c=>c.teeId===selected.frontTeeId)!,b=cards.find(c=>c.teeId===selected.backTeeId)!;
  const color=f.teeColorType&&f.teeColorType===b.teeColorType&&!/^(unknown|unspecified|none|null|default)$/i.test(f.teeColorType)?f.teeColorType:null;
  pairs.push({id:f.teeId,name:color??'Saved tee choice',frontTeeId:f.teeId,backTeeId:b.teeId,method:'member-pair-preference',distance:null,unit:n.scorecardUnit.unit});
 }
 const choice=(c:NormalizedTeeCard):NineChoice=>({id:c.teeId,name:c.teeName??'Tee',rating:c.rating?.value??null,slope:c.slope?.value??null,distance:c.publishedDistance?.value??null});
 return{schemaVersion:'soulgolf.round-nines.v1',pairs,front:front.map(choice),back:back.map(choice),full:cards.filter(c=>cards.filter(t=>t.teeId===c.teeId).length===1&&fullTee(c)).map(choice),selected:{...selected},complete:validNinePair(n,courseId,selected),provenance};
}
export function readNines(value:unknown):NineView|null{return(value as{roundNines?:NineView}|null)?.roundNines?.schemaVersion==='soulgolf.round-nines.v1'?(value as{roundNines:NineView}).roundNines:null;}
