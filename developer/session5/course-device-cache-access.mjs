// Read-only cache access proof: independent of paid course grants and never calls STRACKA.
// Trusted providers must supply real current membership/account state, not a JS flag or balance.
import {createHash} from 'node:crypto';import {verifyDeviceCachePermission} from './course-device-cache-authority.mjs';import {signedMetadata} from './development-enrollment-v2.mjs';
export const DEVICE_CACHE_ACCESS_ROUTE='/session5/course-cache-access';
const sha=b=>createHash('sha256').update(b).digest('hex'),time=x=>Number.isSafeInteger(x)&&x>=0;
export function validateDeviceCacheAccountState(s,{publicId,memberScope,installationScope,now}){
 if(s?.schemaVersion!=='soulgolf.course-cache-account-state.v1'||s.publicId!==publicId||s.memberScope!==memberScope||s.installationScope!==installationScope||!time(s.reviewedAt)||s.reviewedAt>now||!time(s.validUntil)||s.validUntil<=now||!time(s.sequence)||!time(s.providerUpdateSequence)||!['subscriptionActive','accountActive','memberActive'].every(k=>typeof s[k]==='boolean')||typeof s.evidenceRef!=='string'||!s.evidenceRef.trim())throw Error('CACHE_TRUSTED_ACCOUNT_REVIEW_REQUIRED');return s;
}
export function createDeviceCacheAccessHandler({resolvePermission,verifyMember,verifyDevice,getAccountState,signingKeyProvider,pinnedCA,now=Date.now,resolveActiveEnrollment=null}){
 if(![resolvePermission,verifyMember,verifyDevice,getAccountState,signingKeyProvider].every(f=>typeof f==='function'))throw Error('CACHE_ACCESS_TRUSTED_PROVIDERS_REQUIRED');
 return async(req,res)=>{let key;const send=(code,value)=>{if(!res.headersSent){res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'private, no-store, max-age=0'});res.end(JSON.stringify(value));}};
 try{
  if(req.method!=='POST'||req.url!==DEVICE_CACHE_ACCESS_ROUTE){send(404,{available:false});return;}
  if(req.socket?.encrypted!==true||req.socket.authorized!==true||req.headers.origin){send(403,{available:false});return;}
  const auth=req.headers.authorization;if(typeof auth!=='string'||auth.length>16400||!/^Bearer [^\s]+$/.test(auth)){send(403,{available:false});return;}
  let text='';for await(const b of req){text+=b.toString('utf8');if(Buffer.byteLength(text)>2048)throw Error('CACHE_ACCESS_INPUT_BOUND');}
  const input=JSON.parse(text);text='';if(!input||!['publicId','permissionSHA256,publicId'].includes(Object.keys(input).sort().join(','))||
     (input.permissionSHA256!==undefined&&!/^[a-f0-9]{64}$/.test(input.permissionSHA256)))throw Error('CACHE_ACCESS_INPUT');
  const peer=req.socket.getPeerCertificate?.()?.raw;if(!Buffer.isBuffer(peer))throw Error('CACHE_ACCESS_BINDING');
  const peerSHA256=sha(peer),slot=await resolvePermission({publicId:input.publicId,permissionSHA256:input.permissionSHA256,clientCertificateSHA256:peerSHA256});
  if(!slot)throw Error('CACHE_PERMISSION_UNKNOWN');const p=verifyDeviceCachePermission(slot.signedPermission,pinnedCA),permissionSHA256=sha(Buffer.from(slot.signedPermission.payloadBase64,'base64'));
  if(input.publicId!==p.publicId||(input.permissionSHA256!==undefined&&input.permissionSHA256!==permissionSHA256)||peerSHA256!==slot.clientCertificateSHA256)throw Error('CACHE_ACCESS_BINDING');
  const checkedAt=now(),user=await verifyMember(auth.slice(7));if(user?.id!==p.memberScope)throw Error('CACHE_MEMBER_DEVICE_INACTIVE');
  const activeEnrollment=typeof resolveActiveEnrollment==='function'?await resolveActiveEnrollment(req):null;
  if(typeof resolveActiveEnrollment==='function'&&(!activeEnrollment||activeEnrollment.memberScope!==user.id||
     activeEnrollment.installationScope!==p.installationScope||activeEnrollment.clientCertificateSHA256!==peerSHA256||activeEnrollment.validUntil<=checkedAt))throw Error('CACHE_MEMBER_DEVICE_INACTIVE');
  if(await verifyDevice(p,req,user,activeEnrollment)!==true)throw Error('CACHE_MEMBER_DEVICE_INACTIVE');
  const s=await getAccountState({publicId:p.publicId,memberScope:p.memberScope,installationScope:p.installationScope,activeEnrollment});
  validateDeviceCacheAccountState(s,{publicId:p.publicId,memberScope:p.memberScope,installationScope:p.installationScope,now:checkedAt});
  const a={schemaVersion:'soulgolf.course-cache-access.v1',publicId:p.publicId,memberScope:p.memberScope,installationScope:p.installationScope,sequence:s.sequence,providerUpdateSequence:s.providerUpdateSequence,checkedAt,validUntil:s.validUntil,subscriptionActive:s.subscriptionActive,accountActive:s.accountActive,memberActive:s.memberActive};
  key=await signingKeyProvider();const signedAccess=signedMetadata(a,key);send(200,{schemaVersion:'soulgolf.course-cache-access-response.v1',signedPermission:slot.signedPermission,signedAccess,permissionSHA256,providerRequests:0,paidRequestsAuthorized:0});
 }catch{send(403,{available:false,reason:'cache-access-not-current',providerRequests:0,paidRequestsAuthorized:0});}finally{key?.fill(0);}
 };
}
