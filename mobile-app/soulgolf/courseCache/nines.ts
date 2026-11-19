import {composeExplicitNineSelections} from './explicitNine.mjs';
import type {NormalizedCompleteCourse} from '../completeCourse/associationV2/complete-course-normalize.mjs';
import type {SourceId} from '../completeCourse/session';
type NormalizedTeeCard=NormalizedCompleteCourse['teeCards'][number];
export type NineSelection={frontTeeId?:SourceId;backTeeId?:SourceId};
export type NineChoice={id:SourceId;name:string;rating:number|null;slope:number|null;distance:number|null};
export type NineView={schemaVersion:'soulgolf.round-nines.v1';front:readonly NineChoice[];back:readonly NineChoice[];full:readonly NineChoice[];fullTeeId?:SourceId;selected:NineSelection;complete:boolean;provenance:'provider-explicit-ids'|'member-choice'};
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
export function describeNines(n:NormalizedCompleteCourse,courseId:SourceId|undefined,selected:NineSelection,provenance:NineView['provenance']):NineView|null{
 if(courseId===undefined)return null;const cards=n.teeCards.filter(c=>c.courseId===courseId),front=cards.filter(c=>cards.filter(t=>t.teeId===c.teeId).length===1&&nineSide(c)==='front'),back=cards.filter(c=>cards.filter(t=>t.teeId===c.teeId).length===1&&nineSide(c)==='back');if(!front.length||!back.length)return null;
 const choice=(c:NormalizedTeeCard):NineChoice=>({id:c.teeId,name:c.teeName??'Tee',rating:c.rating?.value??null,slope:c.slope?.value??null,distance:c.publishedDistance?.value??null});
 return{schemaVersion:'soulgolf.round-nines.v1',front:front.map(choice),back:back.map(choice),full:cards.filter(c=>cards.filter(t=>t.teeId===c.teeId).length===1&&fullTee(c)).map(choice),selected:{...selected},complete:validNinePair(n,courseId,selected),provenance};
}
export function readNines(value:unknown):NineView|null{return(value as{roundNines?:NineView}|null)?.roundNines?.schemaVersion==='soulgolf.round-nines.v1'?(value as{roundNines:NineView}).roundNines:null;}
