// Owner-local mTLS bridge for Session 4's metadata-only Watch V3 issuer core.
// Default-off. Does not read course rows or make STRACKA requests.
import { createHash, createPublicKey, X509Certificate } from 'node:crypto';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createSoulGolfWatchDirectV3Issuer } from './soulgolf-watch-direct-v3-core.mjs';
import { signedMetadata, verifySignedMetadata, DEVELOPMENT_V2_AUTHORITY_DIRECTORY } from './development-enrollment-v2.mjs';
import { verifyStonyFordV2SourceForWatchV3 } from './watch-v2-cache-access-v3-compat.mjs';
import { privateRead } from './issue-synthetic-device.mjs';
import { deviceEnrollmentCurrent } from './device-revocation-v2.mjs';

export const SCORECARD_WATCH_DIRECT_V3_ROUTE = '/session5/scorecard-watch-direct-v3';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const disabled = async (_req, res) => {
  if (!res.headersSent) { res.writeHead(423, { 'Content-Type':'application/json', 'Cache-Control':'private, no-store, max-age=0' });
    res.end(JSON.stringify({ available:false, error:'WATCH_V3_UNAVAILABLE', providerRequests:0, paidRequestsAuthorized:0 })); }
};

function x963FromCertificate(der) {
  const cert = new X509Certificate(der);
  const spki = cert.publicKey.export({ format:'der', type:'spki' });
  if (cert.publicKey.asymmetricKeyType !== 'ec' || cert.publicKey.asymmetricKeyDetails?.namedCurve !== 'prime256v1' || spki.length < 65) {
    throw Error('WATCH_V3_PHONE_CERTIFICATE_INVALID');
  }
  return spki.subarray(-65);
}

/** Production source-verification adapter shared by the mounted runtime and
 * route tests. `signedAccessV2` is the original cached V2 signedDecision;
 * signer pins are separate from the Development CA used for permission and
 * acquisition records. No V1 access verifier or client-provided trust is used.
 */
export function createV2WatchSourceEnvelopeVerifier({sourceCA,accessSignerPins,validateVerifiedSource,now=Date.now}={}) {
  if (!Buffer.isBuffer(sourceCA) || !Array.isArray(accessSignerPins) || accessSignerPins.length < 1 ||
      accessSignerPins.length > 4 || typeof validateVerifiedSource !== 'function' || typeof now !== 'function') {
    throw Error('WATCH_V3_SOURCE_TRUST_CONFIG_REQUIRED');
  }
  for(const pin of accessSignerPins){
    try{
      if(typeof pin?.keyId!=='string'||!/^[a-f0-9]{64}$/.test(pin.keyId)||typeof pin.publicKeySPKIBase64!=='string')throw Error();
      const der=Buffer.from(pin.publicKeySPKIBase64,'base64');
      if(!der.length||der.toString('base64')!==pin.publicKeySPKIBase64||sha(der)!==pin.keyId)throw Error();
      const key=createPublicKey({key:der,format:'der',type:'spki'});
      if(key.asymmetricKeyType!=='ec'||key.asymmetricKeyDetails?.namedCurve!=='prime256v1')throw Error();
    }catch{throw Error('WATCH_V3_SOURCE_TRUST_CONFIG_REQUIRED');}
  }
  return async ({trustedContext,signedPermission,signedAcquisition,signedAccess}={}) => {
    const verifiedAt=now();
    const verifiedSource=await verifyStonyFordV2SourceForWatchV3({signedPermission,signedAcquisition,
      signedAccessV2:signedAccess,sourceCA,accessSignerPins,trustedContext,now:verifiedAt});
    return validateVerifiedSource({trustedContext,verifiedSource,now:verifiedAt});
  };
}

/** Converts one already TLS-authenticated Node request to Fetch Request/Response
 * for the shared Session 4 core. The peer certificate is closed over and
 * compared with the server-authoritative enrollment before source resolution.
 */
export function createScorecardWatchDirectV3NodeRoute({
  enabled=false, verifyMember, loadTrustedContext, verifySourceEnvelopes, sequenceStore,
  signMetadata, verifyChallenge, pinnedCA, verifyEnrollment=async()=>true, now=Date.now,
}={}) {
  if (enabled !== true) return disabled;
  if (![verifyMember,loadTrustedContext,verifySourceEnvelopes,sequenceStore?.reserve,sequenceStore?.finalize,
    sequenceStore?.consume,signMetadata,verifyChallenge,verifyEnrollment].every(value=>typeof value==='function') || !Buffer.isBuffer(pinnedCA)) {
    throw Error('WATCH_V3_RUNTIME_TRUSTED_DEPENDENCIES_REQUIRED');
  }
  return async (req,res) => {
    let peer;
    try {
      if (req.method !== 'POST' || req.url !== SCORECARD_WATCH_DIRECT_V3_ROUTE) {
        res.writeHead(404,{ 'Cache-Control':'private, no-store, max-age=0' }); res.end(); return;
      }
      if (req.socket?.encrypted !== true || req.socket?.authorized !== true || req.headers.origin || req.headers['sec-fetch-mode']) {
        res.writeHead(403,{ 'Cache-Control':'private, no-store, max-age=0' }); res.end(JSON.stringify({available:false,error:'NATIVE_MTLS_REQUIRED'})); return;
      }
      peer = req.socket.getPeerCertificate?.()?.raw;
      if (!Buffer.isBuffer(peer) || peer.length === 0) throw Error('WATCH_V3_PEER_CERTIFICATE_REQUIRED');
      let size=0; const chunks=[];
      for await (const chunk of req) { const b=Buffer.from(chunk); size+=b.length; if(size>65536) { res.writeHead(413);res.end();return; } chunks.push(b); }
      const body=Buffer.concat(chunks);
      const trustedLoader=async input=>{
        if (!await verifyEnrollment(now())) throw Error('WATCH_V3_ENROLLMENT_REVOKED');
        const context=await loadTrustedContext(input);
        if (!context || context.phoneCertificateSHA256 !== sha(peer)) throw Error('WATCH_V3_PEER_ENROLLMENT_MISMATCH');
        const point=x963FromCertificate(peer);
        if (sha(point)!==context.phonePublicKeyX963SHA256 ||
            !Buffer.from(context.phonePublicKeyX963Base64,'base64').equals(point)) throw Error('WATCH_V3_PEER_KEY_MISMATCH');
        return context;
      };
      const core=createSoulGolfWatchDirectV3Issuer({enabled:true,verifyMember,loadTrustedContext:trustedLoader,
        verifySourceEnvelopes,sequenceStore,signMetadata,verifyChallenge,now});
      const headers=new Headers();
      for (const [name,value] of Object.entries(req.headers)) if (typeof value==='string' && ['authorization','content-type','content-length','origin'].includes(name.toLowerCase())) headers.set(name,value);
      const request=new Request('https://soulgolf-development.invalid'+SCORECARD_WATCH_DIRECT_V3_ROUTE,
        {method:'POST',headers,body,duplex:'half'});
      const result=await core(request),responseBody=Buffer.from(await result.arrayBuffer());
      const outHeaders={}; for (const name of ['content-type','cache-control','x-content-type-options','referrer-policy']) { const v=result.headers.get(name); if(v)outHeaders[name]=v; }
      res.writeHead(result.status,outHeaders);res.end(responseBody);
    } catch {
      if (!res.headersSent) { res.writeHead(403,{ 'Content-Type':'application/json','Cache-Control':'private, no-store, max-age=0' });
        res.end(JSON.stringify({available:false,error:'WATCH_V3_DENIED',providerRequests:0,paidRequestsAuthorized:0})); }
    } finally { peer=null; }
  };
}

/** Explicit, private runtime configuration loader. No defaults enable the route.
 * Signing is limited to the existing Development pinned CA key; it is read
 * only while issuing and zeroed immediately after use. */
async function loadScorecardWatchDirectV3Dependencies(config, runtime, { importImpl=specifier=>import(specifier), fetchImpl=fetch, now=Date.now }={}) {
  const c=config?.scorecardWatchDirectV3;
  if(!c||typeof c!=='object'||Array.isArray(c))throw Error('WATCH_V3_TRUST_CONFIG_REQUIRED');
  const abs=p=>typeof p==='string' && p.startsWith('/') ? p : null;
  const contextPath=abs(c.contextAdapterModulePath), rpcPath=abs(c.sequenceRpcModulePath), credentialsPath=abs(c.adapterCredentialsPath),
    accessPinsPath=abs(c.sourceAccessPinsPath);
  if (!contextPath || !rpcPath || !credentialsPath || !accessPinsPath || c.issuerSigningKey !== 'development-enrollment-ca') throw Error('WATCH_V3_REVIEWED_CONFIG_REQUIRED');
  const credentials=JSON.parse((await privateRead(credentialsPath)).toString('utf8'));
  if (credentials.supabaseUrl!=='https://rhkaerduobytsmezllpe.supabase.co' || typeof credentials.publishableKey!=='string' || !credentials.publishableKey ||
      !/^sb_secret_[A-Za-z0-9_-]{10,}$/.test(credentials.secretKey||'')) throw Error('WATCH_V3_DEVELOPMENT_CREDENTIALS_REQUIRED');
  const [contextModule,rpcModule]=await Promise.all([importImpl(pathToFileURL(resolve(contextPath)).href),importImpl(pathToFileURL(resolve(rpcPath)).href)]);
  const signerPins=JSON.parse((await privateRead(accessPinsPath)).toString('utf8'));
  if (signerPins.schemaVersion!=='soulgolf.course-cache-access-signer-pins.v1' || signerPins.environment!=='development' ||
      !Array.isArray(signerPins.keys) || signerPins.keys.length<1 || signerPins.keys.length>4 ||
      typeof contextModule.createSoulGolfWatchV2ContextAdapters!=='function' ||
      typeof contextModule.validateVerifiedWatchDirectV3Source!=='function' ||
      typeof contextModule.verifyWatchDirectV3StartupAuthority!=='function' ||
      typeof rpcModule.createWatchDirectV3SequenceRpcCallbacks!=='function') throw Error('WATCH_V3_TRUST_ADAPTER_API_REQUIRED');
  const contextAdapters=contextModule.createSoulGolfWatchV2ContextAdapters({supabaseUrl:credentials.supabaseUrl,
    publishableKey:credentials.publishableKey,secretKey:credentials.secretKey,fetchImpl,now});
  if(typeof contextAdapters?.verifyMember!=='function'||typeof contextAdapters?.loadTrustedDirectV3Context!=='function')throw Error('WATCH_V3_PROVIDER_STATUS_CONTEXT_REQUIRED');
  const sequenceStore=rpcModule.createWatchDirectV3SequenceRpcCallbacks({supabaseUrl:credentials.supabaseUrl,
    secretKey:credentials.secretKey,fetchImpl});
  const verifySourceEnvelopes=createV2WatchSourceEnvelopeVerifier({sourceCA:runtime.ca.raw,
    accessSignerPins:signerPins.keys,validateVerifiedSource:contextModule.validateVerifiedWatchDirectV3Source,now});
  const signingKeyProvider=async payload=>{
    const key=await privateRead(resolve(runtime.tlsDirectory,'ca.key'));
    try { return signedMetadata(payload,key); } finally { key.fill(0); }
  };
  const signMetadata=payload=>signingKeyProvider(payload);
  const verifyChallenge=envelope=>verifySignedMetadata(envelope,runtime.ca.raw,8192);
  return {contextAdapters,sequenceStore,verifySourceEnvelopes,signMetadata,verifyChallenge,
    verifyWatchDirectV3StartupAuthority:contextModule.verifyWatchDirectV3StartupAuthority};
}

/** Loads protected service dependencies. Member/device/source/entitlement
 * authorization is evaluated for each request by the issuer core. */
export async function preflightScorecardWatchDirectV3Route(config,runtime,options={}) {
  const c=config?.scorecardWatchDirectV3;
  if(!c||typeof c!=='object'||Array.isArray(c))throw Error('WATCH_V3_TRUST_CONFIG_REQUIRED');
  const dependencies=await loadScorecardWatchDirectV3Dependencies(config,runtime,options);
  let startupAuthority=null;
  if(options.checkStartupAuthority===true){
    if(!runtime.profile?.memberScope)throw Error('WATCH_V3_STARTUP_AUTHORITY_CONFIGURATION_INVALID');
    startupAuthority=await dependencies.verifyWatchDirectV3StartupAuthority({contextAdapters:dependencies.contextAdapters,
      memberScope:runtime.profile.memberScope,now:options.now??Date.now()});
  }
  return {ready:true,serviceAvailable:true,listenerStarted:false,
    databaseAuthorityChecks:options.checkStartupAuthority===true?1:0,providerRequests:0,
    providerStatusSource:'Session4 authenticated Development DB startup authority plus per-challenge/authorize trusted-context reload',
    ...(startupAuthority?{startupAuthority}:{})};
}

export async function prepareScorecardWatchDirectV3Route(config, runtime, options={}) {
  const {contextAdapters,sequenceStore,verifySourceEnvelopes,signMetadata,verifyChallenge}=
    await loadScorecardWatchDirectV3Dependencies(config,runtime,options);
  const {now=Date.now}=options;
  return createScorecardWatchDirectV3NodeRoute({enabled:true,verifyMember:contextAdapters.verifyMember,
    loadTrustedContext:contextAdapters.loadTrustedDirectV3Context,verifySourceEnvelopes,sequenceStore,
    signMetadata,verifyChallenge,pinnedCA:runtime.ca.raw,
    verifyEnrollment:at=>deviceEnrollmentCurrent(DEVELOPMENT_V2_AUTHORITY_DIRECTORY,runtime.profile,at),now});
}
