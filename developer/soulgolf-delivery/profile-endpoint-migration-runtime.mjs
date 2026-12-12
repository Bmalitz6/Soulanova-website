// Separate Development-only startup composition for endpoint-profile renewal.
// This module never enables course acquisition or Watch delivery.
import {createHash,createPrivateKey,createPublicKey,X509Certificate} from 'node:crypto';
import {createRequire} from 'node:module';
import {readOwnerOnly} from './prepare-development-config.mjs';
import {signedMetadata,verifySignedMetadata} from '../session5/development-enrollment-v2.mjs';
import {createEndpointProfileMigrationV1,createEndpointProfileMigrationV1NodeRoute,STABLE_DEVELOPMENT_ORIGIN,STABLE_TLS_MODE} from '../session5/device-profile-endpoint-migration-v1.mjs';

const DEV_URL='https://rhkaerduobytsmezllpe.supabase.co';
const PINNED_ENROLLMENT_CA_SHA256='82fa8b1d49949f0c07898f8bef6096232b4bf0cc67a4e94b74b116390f3d768b';
const REQUIRE=requireForStore();
function requireForStore(){const require=createRequire(import.meta.url);return require;}
const sha=value=>createHash('sha256').update(value).digest('hex');
const unavailable=()=>null;

function exactKeys(value,keys){return value&&typeof value==='object'&&!Array.isArray(value)&&
  JSON.stringify(Object.keys(value).sort())===JSON.stringify([...keys].sort());}

const routeError=(status,code)=>Object.assign(Error(code),{status});

/**
 * Verify a phone-supplied signed enrollment profile against the pinned CA and
 * return only fixed, sanitized failure codes. The signed payload is trusted
 * only under this independent pin; its embedded CA is never a trust anchor.
 * A legacy embedded CA value is normalized to the pinned CA so endpoint
 * migration can repair stale metadata without changing device identity.
 */
export function createPinnedExistingProfileVerifier(caDER,{verify=verifySignedMetadata}={}){
  if(!Buffer.isBuffer(caDER)||typeof verify!=='function')throw Error('PROFILE_VERIFIER_CONFIG_INVALID');
  return envelope=>{
    let profile;
    try{profile=verify(envelope,caDER,16384);}
    catch(error){
      const code=error?.message==='SIGNED_METADATA_BOUND'?'PROFILE_ENVELOPE_FORMAT_INVALID':
        error?.message==='SIGNED_METADATA_INVALID'?'PROFILE_ENVELOPE_SIGNATURE_INVALID':
        'PROFILE_ENVELOPE_VERIFIER_FAILURE';
      throw routeError(code==='PROFILE_ENVELOPE_VERIFIER_FAILURE'?503:403,code);
    }
    if(typeof profile?.caDERBase64!=='string'||
      Buffer.from(profile.caDERBase64,'base64').toString('base64')!==profile.caDERBase64)
      throw routeError(403,'PROFILE_EMBEDDED_CA_MALFORMED');
    if(Buffer.from(profile.caDERBase64,'base64').equals(caDER)) return profile;
    // The envelope signature above proves the profile was issued by the
    // pinned Development CA. Do not trust the profile's own CA field to
    // validate the peer or renewed response; replace only this stale field
    // with the runtime's independently pinned certificate. Subsequent
    // enrollment-row, mTLS peer, device-proof, identity, expiry and atomic
    // replay checks remain mandatory in the migration handler.
    return Object.freeze({...profile,caDERBase64:caDER.toString('base64')});
  };
}

/**
 * Prepare the profile-only endpoint route from protected Development inputs.
 * The route stays absent unless its separate runtime descriptor explicitly
 * opts in. All secret/config reads are owner-only and no values are logged.
 */
export async function prepareIndependentEndpointProfileMigration(c,{verifyMember,tlsLeafCertificateDER,
  readPrivate=readOwnerOnly,loadStoreModule=null}={}){
  if(typeof c?.profileEndpointMigrationRuntimeConfigFile!=='string')return unavailable();
  if(typeof verifyMember!=='function'||!Buffer.isBuffer(tlsLeafCertificateDER))throw Error('PROFILE_ENDPOINT_MIGRATION_STARTUP_CONTEXT_REQUIRED');
  const runtime=JSON.parse(await readPrivate(c.profileEndpointMigrationRuntimeConfigFile));
  if(!exactKeys(runtime,['schemaVersion','environment','enabled','ownerApproved','credentialsFile','enrollmentCACertificateFile','enrollmentCAPrivateKeyFile','enrollmentCASHA256','stableServerCertificateSHA256'])||
    runtime.schemaVersion!=='soulgolf.endpoint-profile-migration-runtime.v1'||runtime.environment!=='development'||
    typeof runtime.enabled!=='boolean'||typeof runtime.ownerApproved!=='boolean')throw Error('PROFILE_ENDPOINT_MIGRATION_RUNTIME_CONFIG_INVALID');
  if(runtime.enabled!==runtime.ownerApproved)throw Error('PROFILE_ENDPOINT_MIGRATION_ROUTE_APPROVAL_PAIR_REQUIRED');
  if(!runtime.enabled)return unavailable();
  for(const field of ['credentialsFile','enrollmentCACertificateFile','enrollmentCAPrivateKeyFile']){
    if(typeof runtime[field]!=='string'||!runtime[field].startsWith('/'))throw Error('PROFILE_ENDPOINT_MIGRATION_RUNTIME_PATHS_REQUIRED');
  }
  const tlsCertificate=new X509Certificate(tlsLeafCertificateDER);
  const stableLeafSHA256=sha(tlsCertificate.raw);
  if(runtime.stableServerCertificateSHA256!==stableLeafSHA256)throw Error('PROFILE_ENDPOINT_MIGRATION_STABLE_LEAF_MISMATCH');
  const caDER=Buffer.from(await readPrivate(runtime.enrollmentCACertificateFile));
  const ca=new X509Certificate(caDER);
  if(!ca.ca||sha(ca.raw)!==PINNED_ENROLLMENT_CA_SHA256||runtime.enrollmentCASHA256!==PINNED_ENROLLMENT_CA_SHA256||
    Date.parse(ca.validFrom)>Date.now()||Date.parse(ca.validTo)<=Date.now())throw Error('PROFILE_ENDPOINT_MIGRATION_CA_PIN_INVALID');
  const keyBytes=Buffer.from(await readPrivate(runtime.enrollmentCAPrivateKeyFile));
  const caPrivateKey=createPrivateKey(keyBytes);
  try{
    if(!createPublicKey(caPrivateKey).export({format:'der',type:'spki'}).equals(ca.publicKey.export({format:'der',type:'spki'})))
      throw Error('PROFILE_ENDPOINT_MIGRATION_CA_KEY_MISMATCH');
  }finally{keyBytes.fill(0);}
  const credentials=JSON.parse(await readPrivate(runtime.credentialsFile));
  if(credentials.supabaseUrl!==DEV_URL||!/^sb_secret_[A-Za-z0-9_-]{10,}$/.test(credentials.secretKey||''))
    throw Error('PROFILE_ENDPOINT_MIGRATION_DEVELOPMENT_CREDENTIALS_INVALID');
  const loadModule=loadStoreModule??(async()=>REQUIRE('./session4/endpoint-profile-migration-store.cjs'));
  const storeModule=await loadModule();
  if(typeof storeModule?.createEndpointProfileMigrationStore!=='function')throw Error('PROFILE_ENDPOINT_MIGRATION_STORE_ADAPTER_REQUIRED');
  const store=storeModule.createEndpointProfileMigrationStore({projectUrl:credentials.supabaseUrl,serviceRoleKey:credentials.secretKey});
  const caPEM=ca.toString();
  const verifyExistingProfile=createPinnedExistingProfileVerifier(caDER);
  const signWithExistingEnrollmentCA=bytes=>signedMetadata(JSON.parse(bytes.toString('utf8')),caPrivateKey);
  const verifyWithExistingEnrollmentCA=envelope=>verifySignedMetadata(envelope,caDER,16384);
  const handler=createEndpointProfileMigrationV1({verifyMember,verifyExistingProfile,loadEnrollment:store.loadEnrollment,
    signWithExistingEnrollmentCA,verifyWithExistingEnrollmentCA,challengeStore:store.challengeStore,
    stableServerLeafSHA256:stableLeafSHA256,stableOrigin:STABLE_DEVELOPMENT_ORIGIN,tlsTrust:STABLE_TLS_MODE});
  return Object.freeze({handler:createEndpointProfileMigrationV1NodeRoute(handler),clientCA:caPEM,
    readiness:{environment:'development',route:'/device/profile-endpoint-renewal-v1',providerRequests:0,paidRequestsAuthorized:0,
      courseAcquisitionEnabled:false,watchTransferEnabled:false}});
}
