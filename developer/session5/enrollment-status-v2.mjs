import {createHash} from 'node:crypto';
import {NO_STORE} from './transient-gps-delivery.mjs';
export const ENROLLMENT_STATUS_ROUTE='/session5/development-enrollment-status';
// No payload/upstream callback. Only independent mTLS/member/device/session status.
export function createEnrollmentStatusHandler({grant,services,deviceCurrent,now=Date.now}){
  return async(req,res)=>{
    let binding=null;
    const send=(status,value={active:false})=>{if(!res.destroyed&&!res.writableEnded){res.writeHead(status,{'Content-Type':'application/json',...NO_STORE});res.end(JSON.stringify(value));}};
    try{
      if(req.method!=='POST'||req.url!==ENROLLMENT_STATUS_ROUTE){send(404);return;}
      const peer=req.socket?.getPeerCertificate?.()?.raw;
      if(grant.developmentPolicyVersion!==2||req.socket?.encrypted!==true||req.socket.authorized!==true||!Buffer.isBuffer(peer)||createHash('sha256').update(peer).digest('hex')!==grant.clientCertificateSHA256||req.headers.origin||req.headers['sec-fetch-mode']){send(403);return;}
      let text='';for await(const chunk of req){text+=chunk.toString('utf8');if(Buffer.byteLength(text)>2048)throw Error('STATUS_REQUEST_BOUND');}
      const input=JSON.parse(text);text=null;
      if(!input||Object.keys(input).sort().join(',')!=='enrollmentId,sessionId'||input.enrollmentId!==grant.enrollmentId||input.sessionId!==grant.sessionId){send(403);return;}
      binding=await services.authorize(req,{publicId:grant.publicId,grantId:grant.grantId,selection:grant.selection});
      if(!binding||!await services.isCurrent(binding)||!await deviceCurrent(grant,now())){send(403);return;}
      const checkedAt=now(),validUntil=Math.min(checkedAt+30000,binding.expiresAt,grant.expiresAt,grant.displayUntil);
      if(validUntil<=checkedAt){send(403);return;}
      send(200,{schemaVersion:'soulgolf.gps.enrollment-status.v1',enrollmentId:grant.enrollmentId,sessionId:grant.sessionId,active:true,checkedAt,validUntil,clientCertificateSHA256:grant.clientCertificateSHA256,binding:{memberScope:grant.memberScope,installationScope:grant.installationScope,grantScope:grant.grantId}});
    }catch{send(403);}finally{if(binding)services.releaseBinding?.(binding);}
  };
}
