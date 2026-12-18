import {base64,gunzipBounded,utf8} from '../outlinesV1/decode';
import {decodeNationalCoursePack,nationalCourseMaxBytes,type NationalCoursePack} from './nationalCoursePack';

type Snapshot={schema:string;snapshotId:string;packs:Record<string,string>};
const schema='soulgolf-national-testflight-snapshot-v1';
const publicId=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;

export function bundledNationalTestFlight(mode=process.env.EXPO_PUBLIC_SOULGOLF_NATIONAL_MODE,channel=process.env.EXPO_PUBLIC_SOULANOVA_CHANNEL){
 return (mode==='bundled-test'||mode==='hosted-test')&&channel==='v2-internal-testflight';
}

/** Decode one course only, from the independently validated internal snapshot. */
export function decodeBundledNationalPack(snapshot:Snapshot,id:string,revision?:string):NationalCoursePack|null{
 if(snapshot.schema!==schema||!(/^[a-f0-9]{64}$/).test(snapshot.snapshotId)||!publicId.test(id)||!Object.hasOwn(snapshot.packs,id))return null;
 const entry=snapshot.packs[id];
 if(typeof entry!=='string'||entry.length>nationalCourseMaxBytes*2)return null;
 try{
  const data=gunzipBounded(base64(entry));
  if(data.length>nationalCourseMaxBytes)return null;
  const pack=decodeNationalCoursePack(JSON.parse(utf8(data)),id);
  return pack&&(!revision||pack.revision===revision)?pack:null;
 }catch{return null;}
}

export function readBundledNationalPack(id:string,revision?:string):NationalCoursePack|null{
 if(!bundledNationalTestFlight())return null;
 // Metro substitutes the locally generated private file for this empty source stub.
 const snapshot=require('./data/nationalCourseSnapshot.json') as Snapshot;
 return decodeBundledNationalPack(snapshot,id,revision);
}
