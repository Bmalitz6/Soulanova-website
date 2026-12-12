import type { Course, Hole, Tee } from '../domain/types.ts';
export const teeKey=(name:string)=>name.trim().toLowerCase().replace(/\s+/g,' ');
export function mergeCourseFacts(course:Course, facts:Course):Course{
 if(course.id!==facts.id)throw new Error('Scorecard course identity mismatch.');
 const holes=new Map<number,Hole>(course.holes.map(h=>[h.number,h]));
 const conflicts:string[]=[];
 for(const incoming of facts.holes){
  const prior=holes.get(incoming.number);
  const checked=(key:'par'|'strokeIndex')=>{const a=prior?.[key],b=incoming[key];if(a!==undefined&&b!==undefined&&a!==b){conflicts.push(`Hole ${incoming.number} ${key}`);return undefined;}return b??a;};
  const yards:Record<string,number>={...prior?.teeYardages};
  for(const [tee,value]of Object.entries(incoming.teeYardages??{})){
   const matching=Object.keys(yards).filter(k=>teeKey(k)===teeKey(tee));
   if(matching.some(k=>yards[k]!==value)){for(const k of matching)delete yards[k];conflicts.push(`Hole ${incoming.number} tee ${tee}`);}
   else if(!matching.length)yards[tee]=value;
  }
  holes.set(incoming.number,{...prior,number:incoming.number,par:checked('par'),strokeIndex:checked('strokeIndex'),teeYardages:yards,features:prior?.features??[]});
 }
 const ambiguousTeeNames=[...new Set([...(course.ambiguousTeeNames??[]),...facts.tees.filter(t=>facts.tees.filter(other=>teeKey(t.name)===teeKey(other.name)).length>1).map(t=>teeKey(t.name))])];
 if(ambiguousTeeNames.length)conflicts.push(`Ambiguous tee labels: ${ambiguousTeeNames.join(', ')}`);
 const tees:Tee[]=[...course.tees];
 for(const tee of facts.tees){const matches=tees.filter(t=>teeKey(t.name)===teeKey(tee.name));if(matches.length===0)tees.push(tee);else if(matches.length===1){const i=tees.indexOf(matches[0]);tees[i]={...tee,...matches[0]};}}
 return {...course,holes:[...holes.values()].sort((a,b)=>a.number-b.number),tees,ambiguousTeeNames,factsNote:conflicts.length?`Conflicting scorecard facts withheld: ${conflicts.join(', ')}.`:'OpenGolfAPI hole/tee scorecard fields; missing entries remain unavailable.'};
}
