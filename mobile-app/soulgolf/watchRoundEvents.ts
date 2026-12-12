export type SyncedWatchScore=Readonly<{id:string;roundId:string;sequence:number;hole:number;strokes:number;putts:number|null;puttFeet:readonly number[];teeClubId:string;bunkerShots:number;penalties:number;fairway:'hit'|'left'|'right'|'na'|null}>;
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const allowed=new Set(['schemaVersion','id','roundId','publicId','sequence','kind','hole','strokes','putts','puttFeet','teeClubId','fairway','bunkerShots','penalties','occurredAt']);
export function validateWatchRoundEvents(value:unknown,roundId:string):SyncedWatchScore[]{
 if(!Array.isArray(value)||value.length>4096||!/^[-A-Za-z0-9_:]{1,150}$/.test(roundId))return[];
 const out:SyncedWatchScore[]=[];
 for(const item of value){
  if(!record(item)||Object.keys(item).some(key=>!allowed.has(key))||item.schemaVersion!==1||item.roundId!==roundId||item.kind!=='score'||!(typeof item.publicId==='string'&&/^[A-Za-z0-9_-]{1,150}$/.test(item.publicId))||typeof item.id!=='string'||!/^[0-9a-f-]{36}$/i.test(item.id)||item.id.length>80||!Number.isSafeInteger(item.sequence)||Number(item.sequence)<1||!Number.isSafeInteger(item.occurredAt)||Number(item.occurredAt)<1||!Number.isSafeInteger(item.hole)||Number(item.hole)<1||Number(item.hole)>18||!Number.isSafeInteger(item.strokes)||Number(item.strokes)<1||Number(item.strokes)>30||item.putts!==null&&item.putts!==undefined&&(!Number.isSafeInteger(item.putts)||Number(item.putts)<0||Number(item.putts)>Number(item.strokes))||item.puttFeet!==undefined&&(!Array.isArray(item.puttFeet)||item.puttFeet.length>10||item.puttFeet.some(value=>!Number.isFinite(value)||Number(value)<0||Number(value)>300))||typeof item.teeClubId!=='string'||item.teeClubId.length>100||!Number.isSafeInteger(item.bunkerShots)||Number(item.bunkerShots)<0||Number(item.bunkerShots)>Number(item.strokes)||!Number.isSafeInteger(item.penalties)||Number(item.penalties)<0||Number(item.penalties)>Number(item.strokes)||item.fairway!==null&&item.fairway!==undefined&&!['hit','left','right','na'].includes(String(item.fairway)))continue;
  out.push(Object.freeze({id:item.id,roundId,sequence:Number(item.sequence),hole:Number(item.hole),strokes:Number(item.strokes),putts:item.putts==null?null:Number(item.putts),puttFeet:Object.freeze(Array.isArray(item.puttFeet)?item.puttFeet.map(Number):[]),teeClubId:item.teeClubId,bunkerShots:Number(item.bunkerShots),penalties:Number(item.penalties),fairway:(item.fairway??null) as SyncedWatchScore['fairway']}));
 }
 const ids=new Set<string>();for(const event of out){if(ids.has(event.id))return[];ids.add(event.id);}
 return out.sort((a,b)=>a.sequence-b.sequence||a.id.localeCompare(b.id));
}
export function latestWatchScores(events:readonly SyncedWatchScore[]):SyncedWatchScore[]{
 const latest=new Map<number,SyncedWatchScore>();for(const e of events){const prior=latest.get(e.hole);if(!prior||e.sequence>prior.sequence)latest.set(e.hole,e);}return [...latest.values()].sort((a,b)=>a.hole-b.hole);
}
