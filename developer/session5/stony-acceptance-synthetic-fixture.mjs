// OFFLINE ONLY: independently invented values/coordinates/IDs; no licensed course data.
// Mirrors sanitized structural counts, not Stony Ford's real geography or scorecard.
export const SYNTHETIC_ACCEPTANCE_ID='SYNTHETIC-SIX-NINE-CARDS';
export function makeStonyAcceptanceFixture({metadata='missing',shuffle=false,markers=false}={}){
 if(!['missing','typed','conflicting','ambiguous'].includes(metadata))throw Error('SYNTHETIC_METADATA_VARIANT');
 const bounds={west:10,east:11,south:20,north:21},point=(h,j=0)=>({latitude:20.2+h*.002+j*.0001,longitude:10.3+h*.001+j*.0002});
 const holes=Array.from({length:18},(_,i)=>({holeId:7001+i,holeNumber:i+1,par:3+i%3,teeGPSCoordinate:point(i),approachGPSCoordinate:point(i,3),greenGPSCoordinate:point(i,6)}));
 const tees=Array.from({length:6},(_,i)=>{const back=i>=3,family=i%3,t={teeId:8001+i,courseId:6001,teeName:'SYNTHETIC '+['Amber','Ivory','Forest'][family],rating:32+i*.3,slope:101+i,par:36,yardage:2700+i*37,holes:holes.slice(back?9:0,back?18:9).map(h=>({holeId:h.holeId,holeNumber:back?h.holeNumber-9:h.holeNumber,par:h.par,yardage:210+h.holeNumber*3+family*17,allocation:h.holeNumber}))};
 if(metadata!=='missing')Object.assign(t,{courseTeeType:back?'BackNine':'FrontNine',teeType:'SYNTHETIC-ADULT',teeColorType:'SYNTHETIC-COLOR-'+family});
 if(metadata==='conflicting'&&i===3)t.teeColorType='SYNTHETIC-CONFLICT';
 if(metadata==='ambiguous'&&i===4){t.teeName=teesName(0);t.teeColorType='SYNTHETIC-COLOR-0';}
 return t;});
 const totals={FairwayTrace:20,GreenTrace:18,BunkerTrace:43,WaterTrace:107,TeeboxTrace:38,HoleBoundry:18},gps=holes.flatMap((h,i)=>Object.entries(totals).map(([gpsType,total])=>({holeId:h.holeId,gpsType,shapes:Array.from({length:Math.floor(total/18)+(i<total%18?1:0)},(_,s)=>[point(i,s/10),point(i,1+s/10),point(i,2+s/10)])})));
 if(markers)gps.push({holeId:holes[0].holeId,gpsType:'FrontMarker',gpsCoordinate:point(0,5)},{holeId:holes[0].holeId,gpsType:'CenterMarker',gpsCoordinate:point(0,6)},{holeId:holes[0].holeId,gpsType:'BackMarker',gpsCoordinate:point(0,7)});
 if(shuffle){holes.reverse();tees.reverse();for(const t of tees)t.holes.reverse();gps.reverse();}
 return {provenance:{synthetic:true,offlineOnly:true,containsLicensedValues:false,actualTypedMetadataVerified:false,actualUnitsVerified:false,notForCustomerInjection:true},root:{publicId:SYNTHETIC_ACCEPTANCE_ID,name:'SYNTHETIC ACCEPTANCE COURSE — NOT STONY FORD',holes,courses:[{courseId:6001,name:'SYNTHETIC 18 HOLES',...(metadata==='missing'?{}:{courseHoleType:'EighteenHole'}),tees}],gpsItems:gps},gps,options:{expectedPublicId:SYNTHETIC_ACCEPTANCE_ID,bounds},expected:{rootHoles:18,teeCards:6,rowsPerCard:9,gpsRecords:markers?111:108,chainCounts:totals,totalChains:244,verifiedFamilyPairing:null,full18Rating:null,publishedUnit:'provider-unconfirmed'}};
}
function teesName(i){return 'SYNTHETIC '+['Amber','Ivory','Forest'][i];}
