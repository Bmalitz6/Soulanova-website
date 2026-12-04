import {createHash} from 'node:crypto';
import {signScorecardWatchV2Permission} from './scorecard-watch-v2-permission.mjs';
import {verifyDeviceLocalScorecardProof} from './scorecard-watch-v2-source-resolver.mjs';

export const SCORECARD_WATCH_V2_ROUTE='/session5/scorecard-watch-v2-permission';
export const SCORECARD_WATCH_V2_CHALLENGE_ROUTE='/session5/scorecard-watch-v2-challenge';
const sha=b=>createHash('sha256').update(b).digest('hex');
const fail=code=>{throw Error(code);};

// All authority comes from the injected Session 4 metadata adapters and source
// snapshot verifier. This endpoint intentionally remains disabled by default.
export function createScorecardWatchV2Issuer({enabled=false,contextAdapters,resolveTrustedSource,
  validateSourceSnapshots,assertCurrentContext,verifyPhoneProof=verifyDeviceLocalScorecardProof,
  challengeStore,verifyDevice,signingKeyProvider,now=Date.now}={}){
 return async(req,res)=>{
  const send=(n,v={available:false,providerRequests:0,paidRequestsAuthorized:0})=>{if(!res.headersSent){res.writeHead(n,{'Content-Type':'application/json','Cache-Control':'private, no-store, max-age=0'});res.end(JSON.stringify(v));}};
  let key;
  try{
   if(req.method!=='POST'||![SCORECARD_WATCH_V2_ROUTE,SCORECARD_WATCH_V2_CHALLENGE_ROUTE].includes(req.url)){send(404);return;}
   if(!enabled){send(423);return;}
   if(req.socket?.encrypted!==true||req.socket.authorized!==true||req.headers.origin){send(403);return;}
   const auth=req.headers.authorization,peer=req.socket.getPeerCertificate?.()?.raw;
   if(typeof auth!=='string'||!/^Bearer [^\s]+$/.test(auth)||!Buffer.isBuffer(peer)||!challengeStore||
      !contextAdapters?.verifyMember||!contextAdapters?.loadTrustedChallengeContext||typeof resolveTrustedSource!=='function'||
      typeof validateSourceSnapshots!=='function'||typeof assertCurrentContext!=='function'||typeof verifyDevice!=='function'||typeof signingKeyProvider!=='function')fail('SCORECARD_WATCH_V2_RUNTIME_UNAVAILABLE');
   let raw='';for await(const b of req){raw+=b.toString('utf8');if(Buffer.byteLength(raw)>131072){send(413);return;}}
   const q=JSON.parse(raw),user=await contextAdapters.verifyMember(auth.slice(7));
   if(!user?.id)fail('SCORECARD_WATCH_V2_MEMBER');
   const peerCertificateDER=new Uint8Array(peer),peerCertificateSHA256=sha(peer);
   if(req.url===SCORECARD_WATCH_V2_CHALLENGE_ROUTE){
    if(!q||Object.keys(q).sort().join(',')!=='installationScope,publicId')fail('SCORECARD_WATCH_V2_CHALLENGE_REQUEST');
    const trusted=await contextAdapters.loadTrustedChallengeContext({publicId:q.publicId,memberScope:user.id,installationScope:q.installationScope,peerCertificateSHA256,peerCertificateDER});
    if(!trusted||trusted.memberScope!==user.id||trusted.publicId!==q.publicId||trusted.phoneInstallationScope!==q.installationScope||
       trusted.phoneCertificateSHA256!==peerCertificateSHA256||trusted.bindingSHA256===undefined||!await verifyDevice(trusted,now()))fail('SCORECARD_WATCH_V2_TRUSTED_CONTEXT_MISSING');
    key=await signingKeyProvider();
    const signedChallenge=await challengeStore.issue(trusted.challengePayload,key,{bindingSHA256:trusted.bindingSHA256});
    send(200,{schemaVersion:'soulgolf.scorecard-watch.v2-challenge-response.v1',signedChallenge,providerRequests:0,paidRequestsAuthorized:0});return;
   }
   const required='installationScope phoneProof publicId signedAccess signedAcquisition signedPermission signedChallenge'.split(' ').sort().join(',');
   if(!q||Object.keys(q).sort().join(',')!==required)fail('SCORECARD_WATCH_V2_PROOF_REQUEST');
   const trusted=await contextAdapters.loadTrustedChallengeContext({publicId:q.publicId,memberScope:user.id,installationScope:q.installationScope,peerCertificateSHA256,peerCertificateDER});
   if(!trusted||trusted.memberScope!==user.id||trusted.publicId!==q.publicId||trusted.phoneInstallationScope!==q.installationScope||
      trusted.phoneCertificateSHA256!==peerCertificateSHA256)fail('SCORECARD_WATCH_V2_CHALLENGE_CONTEXT_MISMATCH');
   const source=await resolveTrustedSource({publicId:q.publicId,memberScope:user.id,installationScope:q.installationScope,
    peerCertificateSHA256,peerCertificateDER,signedPermission:q.signedPermission,signedAcquisition:q.signedAcquisition,
    signedAccess:q.signedAccess,trustedContext:trusted});
   if(!source?.pinnedCA||!source?.verifiedSnapshots||!await verifyDevice(trusted,now()))fail('SCORECARD_WATCH_V2_TRUSTED_SOURCE_MISSING');
   // Re-verify the issuer-signed challenge with the pinned authority before
   // proof verification. No request-provided CA is trusted.
   const verifiedChallenge=await challengeStore.verify(q.signedChallenge,source.pinnedCA);
   if(verifiedChallenge.payload.memberScope!==user.id||verifiedChallenge.payload.phoneInstallationScope!==q.installationScope||
      verifiedChallenge.payload.publicId!==q.publicId||verifiedChallenge.bindingSHA256!==trusted.bindingSHA256)fail('SCORECARD_WATCH_V2_CHALLENGE_CONTEXT_MISMATCH');
   await validateSourceSnapshots({trustedContext:trusted,...source.verifiedSnapshots,now:now()});
   const resolveCurrentContext=()=>contextAdapters.loadTrustedChallengeContext({publicId:q.publicId,memberScope:user.id,installationScope:q.installationScope,peerCertificateSHA256,peerCertificateDER});
   await assertCurrentContext({expected:trusted,current:await resolveCurrentContext()});
   const proofContext={...trusted,sourceAcquisitionSHA256:source.verifiedSource?.sourceAcquisitionSHA256,
    sourceAccessValidUntil:source.verifiedSource?.sourceAccessValidUntil};
   const atomicConsume=async input=>{
      const expected={challengeId:verifiedChallenge.payload.challengeId,payloadSHA256:sha(Buffer.from(verifiedChallenge.payloadBase64,'base64')),bindingSHA256:trusted.bindingSHA256};
      if(!input||input.challengeId!==expected.challengeId||input.payloadSHA256!==expected.payloadSHA256||input.bindingSHA256!==expected.bindingSHA256)return false;
      return verifiedChallenge.consume();
   };
   let verifiedScorecard;
   if(verifyPhoneProof===verifyDeviceLocalScorecardProof){
    const nonceSHA256=sha(Buffer.from(verifiedChallenge.payload.nonceBase64,'base64'));let consumeCalls=0;
    verifiedScorecard=await verifyDeviceLocalScorecardProof({proof:q.phoneProof,phoneCertificateDER:trusted.phoneCertificateDER,now:now(),context:{...proofContext,
     challenge:{...verifiedChallenge.payload,payloadBase64:verifiedChallenge.payloadBase64},consumeChallenge:async(challengeId,nonceDigest,proofExpiry)=>{
      if(++consumeCalls!==1||challengeId!==verifiedChallenge.payload.challengeId||nonceDigest!==nonceSHA256||proofExpiry>verifiedChallenge.payload.expiresAt||proofExpiry<=now())return false;
      return atomicConsume({challengeId,payloadSHA256:sha(Buffer.from(verifiedChallenge.payloadBase64,'base64')),bindingSHA256:trusted.bindingSHA256,consumedAt:now()});
     }} });
    if(consumeCalls!==1)fail('SCORECARD_WATCH_V2_CHALLENGE_NOT_CONSUMED');
   }else{
    verifiedScorecard=await verifyPhoneProof({proof:q.phoneProof,trustedContext:proofContext,signedChallenge:q.signedChallenge,
     verifiedChallenge:verifiedChallenge.payload,verifyDeviceLocalScorecardProof,atomicConsume,resolveCurrentContext,now:now()});
   }
   const scorecard=await contextAdapters.validateVerifiedScorecardSelection({trustedContext:trusted,verifiedScorecard});
   const latest=await resolveCurrentContext();await assertCurrentContext({expected:trusted,current:latest});
   const input=await source.buildPermission({trustedContext:trusted,scorecard,now:now()});
   if(input.memberScope!==user.id||input.phoneInstallationScope!==trusted.phoneInstallationScope||
      input.watchInstallationScope!==trusted.watchInstallationScope||input.pairGeneration!==trusted.pairGeneration||
      input.pairRevision!==trusted.pairRevision||input.roundId!==trusted.roundId||input.roundRevision!==trusted.roundRevision||
      input.course?.id!==scorecard.course.id||input.tee?.id!==scorecard.tee.id||input.hole?.id!==scorecard.hole.id)fail('SCORECARD_WATCH_V2_PERMISSION_BINDING');
   key=await signingKeyProvider();const signedPermission=signScorecardWatchV2Permission(input,key);
   send(200,{schemaVersion:'soulgolf.scorecard-watch.v2-issuer-response.v1',signedPermission,providerRequests:0,paidRequestsAuthorized:0});
  }catch(e){send(403,{available:false,reason:/^[A-Z][A-Z0-9_]{2,79}$/.test(e?.message??'')?e.message:'SCORECARD_WATCH_V2_DENIED',providerRequests:0,paidRequestsAuthorized:0});}
  finally{key?.fill?.(0);}
 };
}
