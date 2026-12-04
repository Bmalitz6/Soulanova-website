// Fixture-only native listener. Cannot load a provider adapter, external body or live scope.
import {createServer} from 'node:https';
import {mkdir,lstat} from 'node:fs/promises';
import {join,dirname} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createSyntheticGPSDeliveryHandler,SYNTHETIC_GPS} from './transient-gps-delivery.mjs';
import {createOwnerMemberBinding,createSupabaseVerifier} from './owner-member-binding.mjs';
import {privateRead,privateIPv4} from './issue-synthetic-device.mjs';
import {deviceEnrollmentCurrent} from './device-revocation-v2.mjs';
import {createEnrollmentStatusHandler,ENROLLMENT_STATUS_ROUTE} from './enrollment-status-v2.mjs';
import {verifySignedMetadata} from './development-enrollment-v2.mjs';
const base=join(dirname(fileURLToPath(import.meta.url)),'private','synthetic-phone-enrollment-2026-11-18');
export function syntheticConfigDirectory(config,path){return config?.schemaVersion==='soulgolf.synthetic-server.v2'?dirname(path):base;}
export async function loadDevelopmentPublicKey(path='/Users/bob/Documents/Soulanova/Soulanova-SoulGolf-Unified-Host-2026-11-13/mobile-app/.env.development.local'){
  const text=(await privateRead(path)).toString('utf8'),values={};
  for(const line of text.split(/\r?\n/)){const m=line.match(/^\s*(?:export\s+)?(EXPO_PUBLIC_SUPABASE_(?:URL|PUBLISHABLE_KEY|ANON_KEY))\s*=\s*(.*?)\s*$/);if(!m)continue;let v=m[2];if((v[0]==='"'&&v.at(-1)==='"')||(v[0]==="'"&&v.at(-1)==="'"))v=v.slice(1,-1);if(v.includes('${')||/[\r\n]/.test(v))throw Error('LITERAL_DEVELOPMENT_CONFIG_REQUIRED');values[m[1]]=v;}
  if(values.EXPO_PUBLIC_SUPABASE_URL!=='https://rhkaerduobytsmezllpe.supabase.co')throw Error('DEVELOPMENT_PROJECT_MISMATCH');
  const key=values.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY||values.EXPO_PUBLIC_SUPABASE_ANON_KEY;if(!key)throw Error('DEVELOPMENT_PUBLIC_KEY_MISSING');return key;
}
export async function startSyntheticPhone(config,{dir=base,hostServices,ready=()=>{}}={}){
  const v2=config?.schemaVersion==='soulgolf.synthetic-server.v2';
  if(!['soulgolf.synthetic-server.v1','soulgolf.synthetic-server.v2'].includes(config?.schemaVersion)||!privateIPv4(config.listenHost)||config.listenPort!==8449||config.grant?.publicId!=='SYNTHETIC-OTTERKILL'||config.grant?.endpoint!==SYNTHETIC_GPS||config.grant?.expiresAt<=Date.now())throw Error('SYNTHETIC_SERVER_CONFIG_REQUIRED');
  if(v2&&(config.activationState!=='owner-confirmed'||config.grant.developmentPolicyVersion!==2||typeof config.revocationAuthorityDirectory!=='string'||!config.revocationAuthorityDirectory.startsWith('/')))throw Error('V2_OWNER_CONFIRMATION_REQUIRED');
  if(v2){
    if(!/^SYNTHETIC-[A-Za-z0-9_-]{1,140}$/.test(config.grant.sessionId)||config.provisioningPackagePath!==join(dir,'device-provisioning-v2.candidate.json'))throw Error('V2_SIGNED_SESSION_REQUIRED');
    const p=JSON.parse((await privateRead(config.provisioningPackagePath)).toString('utf8')),ca=Buffer.from(p.profile.caDERBase64,'base64'),profile=verifySignedMetadata(p.signedProfile,ca,16384);let packet=p;
    if(config.sessionPackagePath){if(config.sessionPackagePath!==join(dir,'sessions',config.grant.sessionId,'session-review.candidate.json'))throw Error('V2_SESSION_PACKAGE_PATH');packet=JSON.parse((await privateRead(config.sessionPackagePath)).toString('utf8'));if(packet.enrollmentId!==profile.enrollmentId||packet.clientCertificateSHA256!==profile.clientCertificateSHA256)throw Error('V2_SESSION_DEVICE_MISMATCH');}
    const session=verifySignedMetadata(packet.signedSession,ca);
    if(JSON.stringify(profile)!==JSON.stringify(p.profile)||JSON.stringify(session)!==JSON.stringify(packet.sessionAuthorization)||session.schemaVersion!=='soulgolf.gps.synthetic-session.v2'||session.syntheticFixture!==config.grant.syntheticFixture||session.enrollmentId!==config.grant.enrollmentId||session.sessionId!==config.grant.sessionId||session.grantId!==config.grant.grantId||session.createdAt!==config.grant.approvedAt||session.expiresAt!==config.grant.expiresAt||session.acquisitionReview.displayUntil!==config.grant.displayUntil||session.binding.memberScope!==config.grant.memberScope||session.binding.installationScope!==config.grant.installationScope||profile.clientCertificateSHA256!==config.grant.clientCertificateSHA256||Date.now()>=profile.enrollmentExpiresAt)throw Error('V2_SIGNED_SESSION_MISMATCH');
  }
  for(const name of ['key','cert','ca'])if(config.tls?.[name]!==join(dir,name==='key'?'server.key':name==='cert'?'server.crt':'ca.crt'))throw Error('SYNTHETIC_TLS_PATH_MISMATCH');
  const ledger=v2?join(dir,'fixture-sessions',config.grant.sessionId):join(dir,'fixture-ledger');await mkdir(ledger,{recursive:true,mode:0o700});const st=await lstat(ledger);if(!st.isDirectory()||st.isSymbolicLink()||(st.mode&0o077))throw Error('PRIVATE_FIXTURE_LEDGER');
  const deviceCurrent=v2?(g,n)=>deviceEnrollmentCurrent(config.revocationAuthorityDirectory,g,n):null;
  if(v2&&!await deviceCurrent(config.grant,Date.now()))throw Error('V2_DEVICE_NOT_ACTIVE');
  const services=hostServices??createOwnerMemberBinding({grant:config.grant,verifyDeviceEnrollment:deviceCurrent,verifyAccessToken:createSupabaseVerifier({publicAnonKey:await loadDevelopmentPublicKey()})}),tls={};for(const name of ['key','cert','ca'])tls[name]=await privateRead(config.tls[name]);
  const handler=createSyntheticGPSDeliveryHandler({grant:config.grant,dir:ledger,verifyDeviceEnrollment:deviceCurrent,...services});
  const status=v2?createEnrollmentStatusHandler({grant:config.grant,services,deviceCurrent}):null;
  const server=createServer({...tls,minVersion:'TLSv1.3',requestCert:true,rejectUnauthorized:true,maxHeaderSize:32768},(req,res)=>(status&&req.url===ENROLLMENT_STATUS_ROUTE?status(req,res):handler(req,res)).catch(()=>res.destroy()));
  server.requestTimeout=10000;server.headersTimeout=10000;
  const stop=()=>{clearTimeout(timer);server.close();server.closeAllConnections();for(const b of Object.values(tls))b.fill(0);};
  const timer=setTimeout(stop,Math.max(1,config.grant.expiresAt-Date.now()));timer.unref();
  server.once('error',stop);
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(config.listenPort,config.listenHost,resolve);});ready();return {server,stop};
}
async function main(){const [action,flag,path,...extra]=process.argv.slice(2);if(action!=='--serve'||flag!=='--config'||!path||extra.length)throw Error('USAGE');const config=JSON.parse((await privateRead(path)).toString('utf8'));const h=await startSyntheticPhone(config,{dir:syntheticConfigDirectory(config,path),ready:()=>console.log('Synthetic-only enrolled native TLS ready on reviewed LAN8449; zero STRACKA access. Device explicit action required; one fixture delivery only.')} );process.once('SIGINT',h.stop);process.once('SIGTERM',h.stop);}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(()=>{console.error('Synthetic listener stopped: check private enrollment configuration, public Development verifier key and port. No provider access or paid request. Sensitive errors withheld.');process.exitCode=1;});
