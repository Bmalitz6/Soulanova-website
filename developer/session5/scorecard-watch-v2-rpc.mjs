// Development-only durable nonce callbacks matching the installed atomic RPCs.
// The secret is passed by the private runtime loader and is never logged.
const DEV_URL='https://rhkaerduobytsmezllpe.supabase.co',SHA=/^[a-f0-9]{64}$/,ID=/^[A-Za-z0-9_-]{16,120}$/;
const exact=(v,keys)=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===[...keys].sort().join(',');
export function createScorecardWatchV2RpcCallbacks({secretKey,fetchImpl=fetch}={}){
 if(!/^sb_secret_[A-Za-z0-9_-]{10,}$/.test(secretKey||'')||typeof fetchImpl!=='function')throw Error('SCORECARD_WATCH_V2_RPC_CONFIGURATION_REQUIRED');
 const rpc=async(name,args)=>{let r;try{r=await fetchImpl(new URL(`/rest/v1/rpc/${name}`,DEV_URL),{method:'POST',headers:{apikey:secretKey,accept:'application/json','content-type':'application/json'},body:JSON.stringify(args),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(5000)});}catch{throw Error('SCORECARD_WATCH_V2_RPC_UNAVAILABLE');}if(!r.ok)throw Error('SCORECARD_WATCH_V2_RPC_REJECTED');try{return await r.json();}catch{throw Error('SCORECARD_WATCH_V2_RPC_INVALID');}};
 return Object.freeze({
  async atomicInsert(x){if(!exact(x,['challengeId','nonceSHA256','payloadSHA256','bindingSHA256','issuedAt','expiresAt'])||!ID.test(x.challengeId||'')||![x.nonceSHA256,x.payloadSHA256,x.bindingSHA256].every(v=>SHA.test(v))||!Number.isSafeInteger(x.issuedAt)||!Number.isSafeInteger(x.expiresAt)||x.expiresAt<=x.issuedAt||x.expiresAt-x.issuedAt>60000)throw Error('SCORECARD_WATCH_V2_RPC_INSERT_INPUT');const result=await rpc('soulgolf_watch_v2_challenge_insert',{p_challenge_id:x.challengeId,p_nonce_sha256:x.nonceSHA256,p_payload_sha256:x.payloadSHA256,p_binding_sha256:x.bindingSHA256,p_issued_at:new Date(x.issuedAt).toISOString(),p_expires_at:new Date(x.expiresAt).toISOString()});if(typeof result!=='boolean')throw Error('SCORECARD_WATCH_V2_RPC_INVALID');return result;},
  async atomicConsume(x){if(!exact(x,['challengeId','payloadSHA256','bindingSHA256','consumedAt'])||!ID.test(x.challengeId||'')||![x.payloadSHA256,x.bindingSHA256].every(v=>SHA.test(v))||!Number.isSafeInteger(x.consumedAt))throw Error('SCORECARD_WATCH_V2_RPC_CONSUME_INPUT');const result=await rpc('soulgolf_watch_v2_challenge_consume',{p_challenge_id:x.challengeId,p_payload_sha256:x.payloadSHA256,p_binding_sha256:x.bindingSHA256});if(typeof result!=='boolean')throw Error('SCORECARD_WATCH_V2_RPC_INVALID');return result;},
 });
}
export const SCORECARD_WATCH_V2_RPC_URL=DEV_URL;
