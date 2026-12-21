import {memberOpenGolf as publicProvider} from '../memberOpenGolf';
import type {Coordinate} from '../canonical/src/domain/types';
import type {DiscoveryCourse} from '../canonical/src/domain/teeTimes/types';
import {distanceMeters,validCoordinate} from '../canonical/src/domain/golf';
import {identityName} from '../canonical/src/data/courseIdentity';
import {normalizeUSStateCode} from '../canonical/src/data/courseDirectory';
import type {LocalCourseCard} from '../fieldRound';
import {
 golfbertFacilityLayouts,golfbertNamedLayout,golfbertPairSearch,matchingGolfbertCourses,readGolfbertCourseMatches,
 readGolfbertPreviewHole,readGolfbertTeeCards,retryableGolfbertMapError,searchGolfbertCourses,
 type GolfbertSearchCourse,type PairMap,
} from './golfbertPreview';

type CardHoles=LocalCourseCard['holes'];
export type ScorecardRouteEvidence={provider:string;id:string;tees:readonly {holes:CardHoles}[];mapTees?:readonly {holes:CardHoles}[];location?:Coordinate};

const courseWords=(name:string)=>name.replace(/['’]/g,'').toLowerCase().match(/[a-z0-9]+/g)
 ?.filter(word=>!['the','of','at','golf','course','country','club'].includes(word))??[];
const facilityKey=(name:string)=>courseWords(name).join(' ');

export function verifiedNineOrder(current:readonly CardHoles[],candidate:readonly CardHoles[]) {
 const registered=candidate.filter(card=>[9,18].includes(card.length)&&card.every((hole,i)=>hole.number===i+1));
 const reference=registered[0];
 if(!reference||registered.some(card=>card.length!==reference.length))return;
 const indexes=reference.map((_,i)=>i);
 const circuits=reference.length===18?[indexes,indexes.slice(0,9),indexes.slice(9)]:[indexes];
 const matches=new Map<string,number[]>();
 for(const circuit of circuits)for(const offset of circuit.keys()){
  const order=Array.from({length:9},(_,i)=>circuit[(offset+i)%circuit.length]);
  const matched=new Set<string>();
  for(const slice of current){
   if(slice.length!==9||slice.some((hole,i)=>hole.yards===undefined||hole.par!==reference[order[i]].par))continue;
   for(const card of registered){
    const yards=order.map(i=>card[i].yards);
    const differences=yards.map((yard,i)=>Math.abs((yard??0)-slice[i].yards!));
    if(differences.some(distance=>distance>35)||differences.filter(distance=>distance<=1).length<7)continue;
    matched.add(yards.join(','));
   }
  }
  if(matched.size>=2){
   const holes=order.map(i=>reference[i].number);
   matches.set(holes.join(','),holes);
  }
 }
 return matches.size===1?matches.values().next().value:undefined;
}

type CandidateGroup={teeOffset:number;rows:GolfbertSearchCourse[]};
export async function resolveGolfbertCourseRoutes(course:DiscoveryCourse,evidence:ScorecardRouteEvidence,signal:AbortSignal):Promise<PairMap[]>{
 const publicScorecard=evidence.provider==='OpenGolfAPI'||evidence.provider==='ClubScorecard';
 if(!publicScorecard&&evidence.provider!=='GolfCourseAPI')return [];
 const first=evidence.tees[0]?.holes;
 const referenceTees=evidence.mapTees??evidence.tees;
 const state=normalizeUSStateCode(course.state);
 if(!first||!state||![9,18].includes(first.length)||!evidence.id||publicScorecard&&course.key!=='course:'+evidence.id)return [];
 const savedLocation=evidence.location??course.course?.location;
 const savedZip=course.zip??course.course?.postalCode;
 const detail=!savedLocation||!savedZip?await publicProvider.detailForSavedCourse(course,signal).catch(()=>null):null;
 const location=detail?.location??savedLocation;
 const postalCode=(detail?.postalCode??savedZip)?.slice(0,5);
 if(!location||!validCoordinate(location)||signal.aborted)return [];
 const candidates=(rows:GolfbertSearchCourse[])=>rows.filter(row=>normalizeUSStateCode(row.state)===state);
 let groups:CandidateGroup[];
 if(first.length===18){
  const leadingPair=/^([a-z0-9]+)\s*(?:[&/]\s*|\s+)([a-z0-9]+)(?:\s+course)?\s+at\s+(.+)$/i.exec(course.name);
  const pair=golfbertPairSearch(course.name)??(leadingPair&&identityName(leadingPair[1])!==identityName(leadingPair[2])
    ?{facility:leadingPair[3],names:leadingPair.slice(1,3)}:undefined);
  if(pair){
   const facility=facilityKey(pair.facility);
   if(!facility)return [];
   const facilityCourse={...course,name:pair.facility};
   const rows=candidates(await searchGolfbertCourses(facility,signal));
   const named=golfbertFacilityLayouts(facilityCourse,rows);
   // Providers sometimes list only the club name for an 18-hole rotation at
   // a 27/36-hole facility. Its card must prove each selected nine separately.
   const unnamed=matchingGolfbertCourses(facilityCourse,rows);
   groups=pair.names.map((name,index)=>({teeOffset:index*9,rows:[...new Map([
    ...named.filter(row=>identityName(golfbertNamedLayout(row.label)?.name??'')===identityName(name)),
    ...unnamed,
   ].map(row=>[row.id,row])).values()]}));
  }else{
   const {matches}=await readGolfbertCourseMatches(course,signal);
   groups=[{teeOffset:0,rows:matches},{teeOffset:9,rows:matches}];
  }
 }else{
  const city=identityName(course.city),zip=postalCode;
  const title=facilityKey(course.name);
  if(!city||!zip||!title)return [];
  const rows=candidates(await searchGolfbertCourses(title+' of '+course.city,signal)).filter(row=>
   identityName(row.city)===city&&row.zip.slice(0,5)===zip&&facilityKey(row.label).startsWith(title+' '));
  groups=[{teeOffset:0,rows}];
 }
 const verified:PairMap[]=[];
 const cardsByProvider=new Map<number,LocalCourseCard[]>();
 for(const {teeOffset,rows} of groups){
  if(!rows.length||rows.length>4||signal.aborted)continue;
  const matches:PairMap[]=[];
  for(const row of rows){
   if(signal.aborted)return [];
   let cards=cardsByProvider.get(row.id);
   if(!cards){
    cards=await readGolfbertTeeCards(row.id,signal).catch(error=>{if(retryableGolfbertMapError(error))throw error;return [];});
    cardsByProvider.set(row.id,cards);
   }
   const order=verifiedNineOrder(referenceTees.map(card=>card.holes.slice(teeOffset,teeOffset+9)),cards.map(card=>card.holes));
   if(!order||signal.aborted)continue;
   // Check both ends of the verified numbering against the independently
   // acquired facility location. Keep geometry associated with its provider.
   const maps=await Promise.all([order[0],order[8]].map(hole=>
    readGolfbertPreviewHole('golfbert-preview-'+row.id,hole,undefined,row.label,signal).catch(error=>{
     if(retryableGolfbertMapError(error))throw error;return null;
    })));
   const [firstMap,lastMap]=maps;
   if(firstMap&&lastMap&&[firstMap,lastMap].every(map=>validCoordinate(map.green)&&distanceMeters(location,map.green)<2500)&&!signal.aborted){
    matches.push({id:row.id,label:row.label,teeOffset,holeOrder:order,
     previews:{[order[0]]:firstMap,[order[8]]:lastMap}});
   }
  }
  const match=matches[0];
  if(!match)continue;
  const endpoints=(route:PairMap)=>[route.holeOrder![0],route.holeOrder![8]].map(hole=>route.previews![hole].green);
  const anchors=endpoints(match);
  if(matches.every(row=>endpoints(row).every((point,index)=>distanceMeters(point,anchors[index])<=20)))verified.push(match);
 }
 // Distinct selected nines cannot reuse the same provider's physical holes.
 if(verified.length===2&&verified[0].id===verified[1].id&&
    verified[0].holeOrder!.some(hole=>verified[1].holeOrder!.includes(hole)))return [];
 return verified;
}
