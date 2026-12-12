import AsyncStorage from '@react-native-async-storage/async-storage';
import type { HoleMapData } from '../domain/holeGeometry';
import { holeFrame } from '../domain/holeFraming';
import { compileHoleIllustration, illustrationKey, illustrationSignature, validIllustration, type HoleIllustration } from '../domain/holeIllustration';

const KEY='@soulgolf-build54/illustrations/v1';
const TTL=24*60*60*1000;
const memory=new Map<string,{model:HoleIllustration;at:number}>();
let hydration:Promise<void>|null=null;
let writeQueue=Promise.resolve();

async function hydrate(){
 if(!hydration)hydration=(async()=>{try{const raw=JSON.parse(await AsyncStorage.getItem(KEY)??'[]');if(!Array.isArray(raw))return;for(const row of raw.slice(0,96)){if(!row||typeof row.key!=='string'||!Number.isFinite(row.at)||Date.now()-row.at<0||Date.now()-row.at>=TTL)continue;const model=row.model as HoleIllustration;if(model?.key===row.key&&validIllustration(model,model?.signature)&&['ODbL-1.0','CC0-1.0'].includes(model.license)&&!model.demo)memory.set(row.key,{model,at:row.at});}}catch{/* A public derived illustration cache cannot change personal round data. */}})();
 await hydration;
}
function persist(){
 const rows=[...memory].filter(([,row])=>['ODbL-1.0','CC0-1.0'].includes(row.model.license)&&!row.model.demo).map(([key,row])=>({key,...row}));
 while(JSON.stringify(rows).length*2>1_500_000)rows.shift();
 writeQueue=writeQueue.catch(()=>{}).then(()=>AsyncStorage.setItem(KEY,JSON.stringify(rows)));
}
export const holeIllustrations={
 peek(data:HoleMapData,width=144,height=192){const key=illustrationKey(data,width,height),signature=illustrationSignature(data,width,height);if(!key||!signature)return null;const row=memory.get(key);return row&&row.model.key===key&&Date.now()-row.at<TTL&&validIllustration(row.model,signature)&&JSON.stringify(row.model.camera)===JSON.stringify(holeFrame(data,width,height))?row.model:null;},
 async get(data:HoleMapData,width=144,height=192){await hydrate();const cached=this.peek(data,width,height);if(cached)return cached;const model=compileHoleIllustration(data,width,height);if(!model)return null;memory.set(model.key,{model,at:Date.now()});while(memory.size>96)memory.delete(memory.keys().next().value!);persist();return model;},
};
