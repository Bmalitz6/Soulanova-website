import type {CompleteHoleView,SourceId} from '../completeCourse/session';
type Source={teeCoverage?:()=>readonly TeeCoverage[];read:()=>CompleteHoleView|null;readHole?:(n:number)=>CompleteHoleView|null;selectTee:(id:SourceId)=>boolean;selectHole:(n:number)=>boolean;selectCourse?:(id:SourceId)=>boolean};
export type TeeSide='Front 9'|'Back 9'|'18 holes'|'Partial card';
export type TeeCoverage=Readonly<{id:SourceId;side:TeeSide;associated:number}>;
// Local projections of the already-authorized RAM session only. No name-based tee pairing or value aggregation.
// Canonical membership must come from the existing verified per-hole source mapping, never card order/local numbering.
export function inspectTeeCoverage(source:Source,now=Date.now()):readonly TeeCoverage[]{
 if(source.teeCoverage)return source.teeCoverage();
 const initial=source.read();if(!initial||(initial.teeId===null&&!source.selectCourse)||initial.displayUntil<=now||!source.readHole||initial.teeChoices.length>64)return[];
 const out:TeeCoverage[]=[];
 try{for(const card of initial.teeChoices){if(!source.selectTee(card.id))continue;const current=source.read();if(!current||current.publicId!==initial.publicId||current.fetchedAt!==initial.fetchedAt||current.displayUntil!==initial.displayUntil)return[];
  const numbers=current.holeNumbers.flatMap(n=>{const r=source.readHole!(n);return r&&(r.distanceScope==='selected-tee'||[r.factSources?.par,r.factSources?.allocation,r.factSources?.distance,r.referenceSources.tee].some(s=>s?.startsWith('courses[')))?[n]:[];});
  const exact=(start:number,count:number)=>numbers.length===count&&Array.from({length:count},(_,i)=>i+start).every(n=>numbers.includes(n));
  out.push({id:card.id,side:exact(1,18)?'18 holes':exact(1,9)?'Front 9':exact(10,9)?'Back 9':'Partial card',associated:numbers.length});
 }}finally{if(initial.teeId!==null)source.selectTee(initial.teeId);else if(initial.courseId!==null)source.selectCourse?.(initial.courseId);source.selectHole(initial.holeNumber);}
 const current=source.read();return current&&current.displayUntil>now&&current.fetchedAt===initial.fetchedAt?out:[];
}
export function teeCardLabel(name:string,id:SourceId,cards:readonly {id:SourceId;name:string}[],coverage:readonly TeeCoverage[]){
 const side=coverage.find(c=>c.id===id)?.side;
 return{title:name,detail:side??(cards.filter(c=>c.name===name).length>1?'Separate tee card':null)};
}
