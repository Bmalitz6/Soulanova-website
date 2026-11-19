import {classifyCourseAccess} from '../canonical/src/data/teeTimes/courseAccess';
import type {CourseAccessReport} from '../canonical/src/data/teeTimes/courseAccess';
import snapshot from './data/directory.json';
import {distanceMeters,validCoordinate} from '../canonical/src/domain/golf';
import type {Course,SearchInput,SearchResult} from '../canonical/src/domain/types';
import {identityName} from '../canonical/src/data/courseIdentity';
import {OpenGolfProvider} from '../canonical/src/data/openGolf';
// No key, provider request or licensed STRACKA payload lives here. ODbL snapshot can be searched offline.
export class MappedCourseDirectory {
 readonly publicDiscovery=true;
 constructor(private backup:Pick<OpenGolfProvider,'search'>|null=new OpenGolfProvider()){}
 async search(query:SearchInput&{radiusMiles?:5|10|25|50},signal?:AbortSignal):Promise<SearchResult>{
  if(signal?.aborted)throw Error('Search cancelled.');
  const origin=query.near,b=snapshot.coverageBounds,covered=origin&&validCoordinate(origin)&&origin.latitude>=b.south&&origin.latitude<=b.north&&origin.longitude>=b.west&&origin.longitude<=b.east;
  let rows=snapshot.courses.map(row=>{const reviewed=row.osmType==='way'&&row.osmId===296970960?{city:'Campbell Hall',state:'NY',postalCode:'10916'}:row.osmType==='way'&&row.osmId===382389545?{city:'Campbell Hall',state:'NY',postalCode:'10916'}:null;
   const count=Number(row.holes);return{id:'osm:'+row.osmType+':'+row.osmId,name:row.name,city:reviewed?.city??row.city,state:reviewed?.state??row.state,postalCode:reviewed?.postalCode??row.postalCode,address:row.address,location:{latitude:row.latitude,longitude:row.longitude},locationSource:'FairwayMapper / OpenStreetMap mapped course centroid (approximate)',osmRef:{type:row.osmType as 'way'|'node'|'relation',id:row.osmId},holes:[],tees:[],holeCount:Number.isInteger(count)&&count>0?count:undefined,source:'FairwayMapper / © OpenStreetMap contributors / ODbL-1.0',demo:false,providerAccess:{...classifyCourseAccess({type:row.accessType}),source:'FairwayMapper / OpenStreetMap',field:row.accessField as CourseAccessReport['field']}};
  }).filter(row=>(!query.name||identityName(row.name).includes(identityName(query.name)))&&(!query.city||identityName(row.city)===identityName(query.city))&&(!query.state||identityName(row.state)===identityName(query.state))&&(!origin||distanceMeters(origin,row.location)<=((query.radiusMiles??50)*1609.344)));
  if(origin)rows=rows.sort((a,b)=>distanceMeters(origin,a.location)-distanceMeters(origin,b.location));
  // Name-only exact matches and covered nearby searches never wait for a failing online provider.
  if(rows.length||covered){const offset=query.offset??0;return{courses:rows.slice(offset,offset+100) as Course[],total:rows.length,nextOffset:rows.length>offset+100?offset+100:undefined,note:'Mapped course directory · © OpenStreetMap contributors · ODbL. Snapshot '+snapshot.fetchedAt.slice(0,10)+'. Locations are approximate; booking eligibility is separately verified.'};}
  if(!this.backup)throw Error('Mapped directory coverage is not available in this area. This is not a verified empty nationwide search.');
  return this.backup.search(query,signal);
 }
}
