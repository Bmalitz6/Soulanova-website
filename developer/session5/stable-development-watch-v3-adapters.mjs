// Compose the existing Session 4 authoritative context and atomic V3 sequence
// RPCs into the stable Development gateway. No licensed rows are handled here.
import { createHash, createPrivateKey, createPublicKey, X509Certificate } from 'node:crypto';
import { constants } from 'node:fs';
import { open } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createScorecardWatchV2RpcCallbacks } from './scorecard-watch-v2-rpc.mjs';
import { createV2WatchSourceEnvelopeVerifier } from './scorecard-watch-direct-v3-runtime.mjs';
import { createDeviceProfileRenewalV3Handler, createDeviceProfileRenewalV3NodeRoute } from './device-profile-renewal-v3.mjs';
import { createScorecardWatchDirectV3HostedHandler, WATCH_DIRECT_V3_HOSTED_PATH } from './scorecard-watch-direct-v3-hosted.mjs';
import { signedMetadata, verifySignedMetadata } from './development-enrollment-v2.mjs';
import { createDevelopmentV3Telemetry, DEVELOPMENT_V3_TELEMETRY_DIRECTORY } from './development-v3-telemetry.mjs';

const DEV_URL = 'https://rhkaerduobytsmezllpe.supabase.co';
const HASH = /^[a-f0-9]{64}$/;
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][0-9a-f]{3}-[a-f0-9]{12}$/i;
const sha = value => createHash('sha256').update(value).digest('hex');
async function privateFile(path, { maxBytes=65536, owner=process.getuid?.() }={}) {
  if (typeof path !== 'string' || !path.startsWith('/')) throw Error('WATCH_V3_PRIVATE_PATH_REQUIRED');
  let handle;
  try {
    handle=await open(path,constants.O_RDONLY|(constants.O_NOFOLLOW??0));
    const state=await handle.stat();
    if(!state.isFile()||(state.mode&0o077)!==0||(owner!==undefined&&state.uid!==owner)||state.size>maxBytes)throw Error('WATCH_V3_PRIVATE_FILE_REQUIRED');
    return await handle.readFile();
  } catch(error) {
    if(/^WATCH_V3_/.test(error?.message||''))throw error;
    throw Error('WATCH_V3_PRIVATE_FILE_REQUIRED');
  } finally { await handle?.close().catch(()=>{}); }
}
async function privateJSON(path, readPrivate=privateFile) {
  try { return JSON.parse((await readPrivate(path)).toString('utf8')); }
  catch (error) { if (/^WATCH_V3_/.test(error?.message || '')) throw error; throw Error('WATCH_V3_PRIVATE_JSON_INVALID'); }
}

function challengeStoreFromRpc(rpc) {
  if (typeof rpc?.atomicInsert !== 'function' || typeof rpc?.atomicConsume !== 'function') throw Error('WATCH_V3_ATOMIC_CHALLENGE_RPC_REQUIRED');
  return Object.freeze({
    durable:true, atomic:true,
    async insert(value) {
      return rpc.atomicInsert({ challengeId:value.challengeId, nonceSHA256:value.nonceSHA256,
        payloadSHA256:value.challengePayloadSHA256, bindingSHA256:value.bindingSHA256,
        issuedAt:value.createdAt, expiresAt:value.expiresAt });
    },
    async consume(value) {
      return rpc.atomicConsume({ challengeId:value.challengeId, payloadSHA256:value.challengePayloadSHA256,
        bindingSHA256:value.bindingSHA256, consumedAt:value.now });
    },
  });
}

function fetchHandlerAsNodeRoute(handler, path, {maxBytes=65536}={}) {
  if(typeof handler!=='function')throw Error('WATCH_V3_FETCH_HANDLER_REQUIRED');
  return async(req,res)=>{
    const send=(status,error)=>{if(!res.headersSent){res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'private, no-store, max-age=0','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify({available:false,error,providerRequests:0,paidRequestsAuthorized:0}));}};
    try{
      if(req.method!=='POST'||req.url!==path)return send(404,'NOT_FOUND');
      if(req.socket?.encrypted!==true||req.headers.origin||req.headers['sec-fetch-mode'])return send(403,'NATIVE_CLIENT_REQUIRED');
      const chunks=[];let size=0;for await(const chunk of req){const bytes=Buffer.from(chunk);size+=bytes.length;if(size>maxBytes)return send(413,'REQUEST_TOO_LARGE');chunks.push(bytes);}
      const headers={};for(const name of ['authorization','content-type'])if(typeof req.headers[name]==='string')headers[name]=req.headers[name];
      const request=new Request('https://golf-dev.soulanova.com'+path,{method:'POST',headers,body:Buffer.concat(chunks),duplex:'half'});
      const result=await handler(request),body=Buffer.from(await result.arrayBuffer()),out={};
      for(const name of ['content-type','cache-control','x-content-type-options','referrer-policy']){const value=result.headers.get(name);if(value)out[name]=value;}
      res.writeHead(result.status,out);res.end(body);
    }catch{send(403,'WATCH_V3_DENIED');}
  };
}

function validateSourcePins(pins) {
  if (pins?.schemaVersion !== 'soulgolf.course-cache-access-signer-pins.v1' || pins.environment !== 'development' ||
      !Array.isArray(pins.keys) || pins.keys.length < 1 || pins.keys.length > 4) throw Error('WATCH_V3_SOURCE_PINS_REQUIRED');
  for (const pin of pins.keys) {
    if (typeof pin?.publicKeySPKIBase64 !== 'string' || !HASH.test(pin.keyId || '')) throw Error('WATCH_V3_SOURCE_PINS_INVALID');
    const der = Buffer.from(pin.publicKeySPKIBase64, 'base64');
    if (!der.length || der.toString('base64') !== pin.publicKeySPKIBase64 || sha(der) !== pin.keyId) throw Error('WATCH_V3_SOURCE_PINS_INVALID');
  }
  return pins.keys;
}

/**
 * Low-level composition seam. Production callers supply only the existing
 * authoritative Session 4 context adapter, verified source adapter, and
 * durable RPC callbacks; the function does not create trust from request data.
 */
export function createStableDevelopmentWatchV3Handlers({ profileRevision,
  contextAdapters, verifySourceEnvelopes, sequenceStore, renewalRPC, signMetadata, verifyChallenge, telemetry=null, now=Date.now }={}) {
  const wrapNode=(route,handler)=>telemetry ? telemetry.wrapNode(route,handler) : handler;
  if (!Number.isSafeInteger(profileRevision) || profileRevision < 0 ||
      typeof contextAdapters?.verifyMember !== 'function' || typeof contextAdapters?.loadTrustedDirectV3Context !== 'function' ||
      typeof verifySourceEnvelopes !== 'function' ||
      typeof renewalRPC?.atomicInsert !== 'function' || typeof renewalRPC?.atomicConsume !== 'function' ||
      typeof signMetadata !== 'function' || typeof verifyChallenge !== 'function' ||
      !['reserve','finalize','consume'].every(name => typeof sequenceStore?.[name] === 'function'))
    throw Error('WATCH_V3_TRUSTED_ADAPTERS_REQUIRED');

  const loadTrustedContext = async input => {
    const value = await contextAdapters.loadTrustedDirectV3Context(input);
    if (!value || value.memberScope !== input.memberScope || value.phoneInstallationScope !== input.installationScope ||
        value.publicId !== input.publicId || value.coursePayloadAvailable !== false || value.providerRequests !== 0 ||
        value.paidRequestsAuthorized !== 0) throw Error('WATCH_V3_TRUSTED_CONTEXT_INVALID');
    // This is a server-owned Development profile generation, not a client
    // assertion. It is static for the initial stable-host profile lineage.
    return Object.freeze({ ...value, profileRevision });
  };
  const renewalChallengeStore = challengeStoreFromRpc(renewalRPC);
  const profileFetchHandler = createDeviceProfileRenewalV3Handler({ enabled:true,
    verifyMember:contextAdapters.verifyMember, loadTrustedContext, verifySourceEnvelopes,
    challengeStore:renewalChallengeStore, signMetadata, verifyChallenge, now });
  const scorecardWatchV3FetchHandler=createScorecardWatchDirectV3HostedHandler({ enabled:true,
      verifyMember:contextAdapters.verifyMember, loadTrustedContext, verifySourceEnvelopes,
      sequenceStore, signMetadata, verifyChallenge, now });
  return {
    profileRenewalHandler:wrapNode('profile_renewal',createDeviceProfileRenewalV3NodeRoute(profileFetchHandler)),
    scorecardWatchV3Handler:wrapNode('watch_authorization',fetchHandlerAsNodeRoute(scorecardWatchV3FetchHandler,WATCH_DIRECT_V3_HOSTED_PATH)),
    scorecardWatchV3FetchHandler, telemetry, profileRenewalEnabled:true, scorecardWatchV3Enabled:true,
  };
}

/** Loads a protected, Development-only runtime descriptor and assembles the
 * existing Session 4 adapters, V2 source verifier, atomic challenge RPC, V3
 * sequence RPC and current Development CA signer. No listener is started. */
export async function prepareStableDevelopmentWatchV3Handlers(config, { fetchImpl=fetch, now=Date.now,
  importImpl=specifier=>import(specifier), readPrivate=privateFile, telemetryFactory=createDevelopmentV3Telemetry }={}) {
  if (!config || config.schemaVersion !== 'soulgolf.stable-watch-v3-runtime.v1' ||
      config.environment !== 'development' || typeof config.enabled !== 'boolean' || typeof config.ownerApproved !== 'boolean') {
    throw Error('WATCH_V3_RUNTIME_CONFIG_INVALID');
  }
  // Legacy enabled/ownerApproved fields are accepted for compatibility but
  // never control endpoint availability. Exact request authentication,
  // authoritative entitlement, device/source/recipient checks and durable
  // replay/sequence controls remain in the handlers below.
  let telemetry=null;
  if (config.telemetryDirectory !== undefined) {
    if (config.telemetryDirectory !== DEVELOPMENT_V3_TELEMETRY_DIRECTORY) throw Error('WATCH_V3_TELEMETRY_CONFIGURATION_INVALID');
    telemetry=telemetryFactory({directoryPath:config.telemetryDirectory,now});
    await telemetry.ready();
  } else {
    throw Error('WATCH_V3_TELEMETRY_CONFIGURATION_REQUIRED');
  }
  const requiredPaths = ['credentialsFile','contextAdapterModulePath','sourceAccessPinsFile','issuerCertificateFile','issuerPrivateKeyFile',
    'sequenceRpcModulePath'];
  for (const key of requiredPaths) if (typeof config[key] !== 'string' || !config[key].startsWith('/')) throw Error('WATCH_V3_RUNTIME_PATHS_REQUIRED');
  if (!Number.isSafeInteger(config.profileRevision) || config.profileRevision < 0) throw Error('WATCH_V3_PROFILE_REVISION_REQUIRED');

  const credentials = await privateJSON(config.credentialsFile, readPrivate);
  if (credentials.supabaseUrl !== DEV_URL || !/^sb_publishable_[A-Za-z0-9_-]{10,}$/.test(credentials.publishableKey || '') ||
      !/^sb_secret_[A-Za-z0-9_-]{10,}$/.test(credentials.secretKey || '')) throw Error('WATCH_V3_DEVELOPMENT_CREDENTIALS_INVALID');
  const [contextModule, sequenceModule, pins, caBytes, keyBytes] = await Promise.all([
    importImpl(pathToFileURL(resolve(config.contextAdapterModulePath)).href),
    importImpl(pathToFileURL(resolve(config.sequenceRpcModulePath)).href),
    privateJSON(config.sourceAccessPinsFile, readPrivate), readPrivate(config.issuerCertificateFile), readPrivate(config.issuerPrivateKeyFile),
  ]);
  const ca = new X509Certificate(caBytes), privateKey = createPrivateKey(keyBytes);
  try {
    if (!ca.ca || !createPublicKey(privateKey).export({format:'der',type:'spki'}).equals(ca.publicKey.export({format:'der',type:'spki'}))) {
      throw Error('WATCH_V3_ISSUER_KEY_MISMATCH');
    }
  } finally { keyBytes.fill(0); }
  if (typeof contextModule.createSoulGolfWatchV2ContextAdapters !== 'function' ||
      typeof contextModule.validateVerifiedWatchDirectV3Source !== 'function' ||
      typeof contextModule.verifyWatchDirectV3StartupAuthority !== 'function' ||
      typeof sequenceModule?.createWatchDirectV3SequenceRpcCallbacks !== 'function') throw Error('WATCH_V3_EXISTING_TRUST_ADAPTER_API_REQUIRED');

  const contextAdapters = contextModule.createSoulGolfWatchV2ContextAdapters({ supabaseUrl:credentials.supabaseUrl,
    publishableKey:credentials.publishableKey, secretKey:credentials.secretKey, fetchImpl, now });
  const sequenceStore = sequenceModule.createWatchDirectV3SequenceRpcCallbacks({ supabaseUrl:credentials.supabaseUrl,
    secretKey:credentials.secretKey, fetchImpl, now });
  const renewalRPC = createScorecardWatchV2RpcCallbacks({ secretKey:credentials.secretKey, fetchImpl });
  const verifySourceEnvelopes = createV2WatchSourceEnvelopeVerifier({ sourceCA:ca.raw,
    accessSignerPins:validateSourcePins(pins), validateVerifiedSource:contextModule.validateVerifiedWatchDirectV3Source, now });
  const signMetadata = async payload => {
    const bytes = await readPrivate(config.issuerPrivateKeyFile), key = createPrivateKey(bytes);
    try { return signedMetadata(payload, key); } finally { bytes.fill(0); }
  };
  const verifyChallenge = envelope => verifySignedMetadata(envelope, ca.raw, 8192);
  const handlers = createStableDevelopmentWatchV3Handlers({ profileRevision:config.profileRevision,
    contextAdapters, verifySourceEnvelopes, sequenceStore, renewalRPC, signMetadata, verifyChallenge, telemetry, now });
  return Object.freeze({ ...handlers, startupAuthority:contextModule.verifyWatchDirectV3StartupAuthority,
    runtime:{ environment:'development', stableOrigin:'https://golf-dev.soulanova.com', providerRequests:0, paidRequestsAuthorized:0,
      profileRenewalEnabled:true, scorecardWatchV3Enabled:true } });
}
