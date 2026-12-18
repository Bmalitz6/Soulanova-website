import {readFileSync} from 'node:fs';
import {programVisualSource} from '../tests/support/programVisualSource.mjs';

const input=JSON.parse(readFileSync(process.argv[2],'utf8'));
if(!Array.isArray(input))throw Error('Expected course pack rows');
const source=programVisualSource();
const {decodeNationalCoursePack,nationalCourseLayout,nationalPackMatchesCourse}=source.load('soulgolf/satellite/nationalCoursePack.ts');
const {prepareNationalWatchImages}=source.load('soulgolf/satellite/manualWatchHoleImage.ts');
const {layoutFlyoverTrack}=source.load('soulgolf/satellite/holeFlyover.ts');
const accepted=[],excluded=[];

for(const row of input){
 const id=row.courseId;
 try{
  const pack=decodeNationalCoursePack(JSON.parse(row.payload),id);
  if(!pack||pack.revision!==row.revision)throw Error('invalid course package');
  const identity=pack.identity;
  const selection={key:'course:'+id,name:identity.name,city:identity.city,state:identity.state,zip:identity.postalCode,
   countryCode:identity.countryCode,source:'course-api'};
  if(!nationalPackMatchesCourse(pack,selection))throw Error('invalid directory identity');
  const layout=nationalCourseLayout(pack);
  const images=prepareNationalWatchImages(layout,identity.physicalHoles);
  if(images?.size!==identity.physicalHoles)throw Error('incomplete Watch maps');
  const descriptors=[...images].map(([hole,holeImage])=>({hole,holeImage,par:4,yards:400,strokes:null,putts:null}));
  if(JSON.stringify(descriptors).length>=42000)throw Error('Watch payload exceeds round limit');
  for(const [hole,image] of images){
   const targets=JSON.parse(image).greenTargets;
   if(!targets.front||!targets.center||!targets.back||!layoutFlyoverTrack(layout,hole))throw Error('incomplete green targets or route');
  }
  accepted.push(id);
 }catch(error){excluded.push({id,reason:error.message});}
}
console.log(JSON.stringify({accepted,excluded}));
