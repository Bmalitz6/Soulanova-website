// Owner-local setup only. No provider/identity requests, listener, grant or installation key generation.
import {mkdir,lstat,open,readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {homedir} from 'node:os';
import {X509Certificate,createPrivateKey,createPublicKey} from 'node:crypto';
import {privateJSON} from './session4/adapter.mjs';
const DEV_REF='rhkaerduobytsmezllpe';
export async function readOwnerOnly(file){const s=await lstat(file);if(!s.isFile()||s.isSymbolicLink()||(s.mode&0o077)||s.uid!==process.getuid())throw Error('Owner-only regular file required');return readFile(file,'utf8');}
export async function prepareDevelopmentConfig({envFile,accountingDirectory,outputDirectory}={}){
 const permitted=new Set(['EXPO_PUBLIC_SUPABASE_URL','EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY','EXPO_PUBLIC_SOULGOLF_OWNER_USER_ID','EXPO_PUBLIC_SOULGOLF_DEVELOPMENT_PROJECT_REF']);const env={};
 for(const line of (await readOwnerOnly(envFile)).split(/\r?\n/)){const at=line.indexOf('=');if(at<0||line.trimStart().startsWith('#'))continue;const name=line.slice(0,at).trim();if(!permitted.has(name))continue;let value=line.slice(at+1).trim();if((value.startsWith('"')&&value.endsWith('"'))||(value.startsWith("'")&&value.endsWith("'")))value=value.slice(1,-1);env[name]=value;}
 if(env.EXPO_PUBLIC_SUPABASE_URL!=='https://'+DEV_REF+'.supabase.co'||env.EXPO_PUBLIC_SOULGOLF_DEVELOPMENT_PROJECT_REF!==DEV_REF||!env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY||!/^([a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12})$/i.test(env.EXPO_PUBLIC_SOULGOLF_OWNER_USER_ID??''))throw Error('Existing Development owner configuration unavailable');
 const accounting=await lstat(accountingDirectory);if(!accounting.isDirectory()||accounting.isSymbolicLink()||(accounting.mode&0o077)||accounting.uid!==process.getuid())throw Error('Existing private accounting directory required');
 await mkdir(outputDirectory,{mode:0o700,recursive:true});const dir=await lstat(outputDirectory);if(!dir.isDirectory()||dir.isSymbolicLink()||(dir.mode&0o077)||dir.uid!==process.getuid())throw Error('Private setup directory required');
 const configPath=join(outputDirectory,'development-delivery.json');
 const config={schema:1,mode:'development-only',developmentProjectRef:DEV_REF,ownerId:env.EXPO_PUBLIC_SOULGOLF_OWNER_USER_ID,developmentPublishableKey:env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,accountingDirectory:resolve(accountingDirectory),listenerSeparatelyApproved:true,liveProviderDeliveryEnabled:false,httpsOrigin:null,listenHost:null,port:null,tlsKeyFile:null,tlsCertificateFile:null,installationPublicKey:null,installationEnrollmentOwnerVerified:false,approval:null};
 let created=false;
 try{const fd=await open(configPath,'wx',0o600);try{await fd.writeFile(JSON.stringify(config,null,2)+'\n');await fd.sync();created=true;}finally{await fd.close();}}catch(e){if(e.code!=='EEXIST')throw e;await readOwnerOnly(configPath);}
 // Return status/path only. Never return the loaded owner/key values.
 return {configPath,created,readiness:await inspectDevelopmentConfig(configPath)};
}
export async function inspectDevelopmentConfig(configPath){
 await readOwnerOnly(configPath);const c=await privateJSON(configPath);
 const checks={developmentOnly:c.mode==='development-only'&&c.developmentProjectRef===DEV_REF,ownerConfigured:typeof c.ownerId==='string'&&!!c.ownerId,developmentKeyConfigured:typeof c.developmentPublishableKey==='string'&&!!c.developmentPublishableKey,liveProviderDisabled:c.liveProviderDeliveryEnabled===false,paidGrantAbsent:c.approval===null,httpsOriginConfigured:false,tlsAssetsConfigured:false,tlsCertificateIdentityValid:false,installationKeyConfigured:false,installationEnrollmentVerified:c.installationEnrollmentOwnerVerified===true};
 try{const u=new URL(c.httpsOrigin);checks.httpsOriginConfigured=!/^(localhost|127\.|0\.0\.0\.0|\[::1\])/i.test(u.hostname)&&u.protocol==='https:'&&!u.username&&!u.password&&!u.search&&!u.hash&&(u.pathname==='/'||u.pathname==='')&&!!c.listenHost&&Number.isInteger(c.port);}catch{}
 if(typeof c.tlsKeyFile==='string'&&typeof c.tlsCertificateFile==='string')try{const key=await readOwnerOnly(c.tlsKeyFile),cert=await readOwnerOnly(c.tlsCertificateFile);checks.tlsAssetsConfigured=true;const x=new X509Certificate(cert),privateKey=createPrivateKey(key),url=new URL(c.httpsOrigin);const publicBytes=createPublicKey(privateKey).export({type:'spki',format:'der'});checks.tlsCertificateIdentityValid=!!x.checkHost(url.hostname)&&new Date(x.validFrom).getTime()<=Date.now()&&Date.now()<new Date(x.validTo).getTime()&&x.publicKey.export({type:'spki',format:'der'}).equals(publicBytes);}catch{}
 checks.installationKeyConfigured=typeof c.installationPublicKey==='string'&&/^[A-Za-z0-9+/]{43}=$/.test(c.installationPublicKey)&&Buffer.from(c.installationPublicKey,'base64').length===32;
 return {checks,status:checks.developmentOnly&&checks.httpsOriginConfigured&&checks.tlsAssetsConfigured&&checks.tlsCertificateIdentityValid&&checks.installationKeyConfigured&&checks.installationEnrollmentVerified?'SETUP_CONFIGURED_REQUIRES_SYNTHETIC_DEVICE_ACCEPTANCE':'SETUP_BLOCKED',physicalDeviceTrustVerified:false,liveRequestsAllowed:false};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 if(process.argv[2]!=='--prepare-owner-approved-development-config'){process.stderr.write('Explicit owner setup mode required.\n');process.exitCode=1;}
 else try{const home=homedir();const result=await prepareDevelopmentConfig({envFile:resolve('mobile-app/.env.development.local'),accountingDirectory:join(home,'Library/Application Support/SoulGolf Build10'),outputDirectory:join(home,'Library/Application Support/Soulanova Session3 Delivery')});process.stdout.write(JSON.stringify(result.readiness)+'\n');}catch{process.stderr.write('Private Development setup unavailable; values withheld.\n');process.exitCode=1;}
}
