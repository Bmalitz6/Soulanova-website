// One immutable receive transaction. Grant issuance does not contact STRACKA.
import {createInstallationAuthorizer} from './owner-delivery.mjs';
export function createReceiveGrant({binding,publicId,expiresAt,prepareAttempt,now=Date.now}){
 const grantId=binding.grantId;
 if(!/^[A-Za-z0-9_-]{1,150}$/.test(publicId??'')||!Number.isFinite(expiresAt)||expiresAt<=now())throw Object.assign(Error('Receive grant expired'),{code:'GOLF_GRANT_EXPIRED'});
 const approval={publicId,grantId,deliveryUntil:expiresAt};const authorize=createInstallationAuthorizer({...binding,approval,now});let attempted=false;
 const handler=async(req,res)=>{
  const send=(status,code)=>{res.soulGolfAuthorizationCode=code;res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'private, no-store','CDN-Cache-Control':'no-store','X-SoulGolf-Device-Persistence':'disabled','X-SoulGolf-Fetched-At':String(now()),'X-SoulGolf-Display-Until':String(expiresAt)});res.end(JSON.stringify({state:'connected',code,retryAllowed:false}));};
  if(expiresAt<=now())return send(410,'GOLF_GRANT_EXPIRED');
  if(attempted)return send(409,'GOLF_GRANT_CONSUMED');
  if(req.method!=='POST'||req.url!=='/course-once')return send(405,'GOLF_RECEIVE_METHOD');
  let body='',input;try{for await(const chunk of req){body+=chunk;if(Buffer.byteLength(body)>2048)return send(413,'GOLF_RECEIVE_BODY');}input=JSON.parse(body);}catch{return send(400,'GOLF_RECEIVE_BODY');}
  if(Object.keys(input??{}).sort().join(',')!=='publicId,requestId'||input.publicId!==publicId)return send(403,'GOLF_RECEIVE_SCOPE');
  const replay=()=>({method:req.method,url:req.url,socket:req.socket,headers:req.headers,soulGolfRequestId:input.requestId,async *[Symbol.asyncIterator](){yield Buffer.from(body);}});
  if(!await authorize(replay(),{publicId,grantId}))return send(403,'GOLF_RECEIVE_PROOF');
  if(attempted)return send(409,'GOLF_GRANT_CONSUMED');
  // Fail closed after any authorized attempt. Durable provider seals additionally survive restart.
  attempted=true;
  try{const attempt=await prepareAttempt();if(expiresAt<=now())return send(410,'GOLF_GRANT_EXPIRED');const upstream=attempt.createDeviceHandler({...binding,grantId,deliveryUntil:Math.min(expiresAt,attempt.deadline())});return await upstream(replay(),res);}catch{if(res.headersSent)res.destroy();else send(423,'GOLF_GRANT_UNAVAILABLE');}
 };
 return{handler,isReady:()=>!attempted&&expiresAt>now(),sourceClass:'STRACKA_INTERNAL',grantId,publicId,expiresAt};
}
