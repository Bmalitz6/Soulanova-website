// Operator entry point only. Never imported by mobile; never executed in automated validation.
import {readFile,lstat} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {prepareOwnerHTTPS,developmentMemberVerifier} from './owner-delivery.mjs';
import {inspectDevelopmentConfig} from './prepare-development-config.mjs';
import {DeveloperAdapter,privateJSON} from './session4/adapter.mjs';
async function privateBytes(file){const s=await lstat(file);if(!s.isFile()||s.isSymbolicLink()||(s.mode&0o077))throw Error('Owner-only TLS file required');return readFile(file);}
export async function startOwnerDelivery(configPath){
 const c=await privateJSON(configPath);
 const readiness=await inspectDevelopmentConfig(configPath);
 if(readiness.status!=='SETUP_CONFIGURED_REQUIRES_SYNTHETIC_DEVICE_ACCEPTANCE')throw Error('HTTPS host or native enrollment unavailable');
 if(c.listenerSeparatelyApproved!==true||c.developmentProjectRef!=='rhkaerduobytsmezllpe'||typeof c.listenHost!=='string'||!c.listenHost||!Number.isInteger(c.port)||c.port<1024||c.port>65535||!c.ownerId||!c.installationPublicKey||!c.developmentPublishableKey||!c.accountingDirectory)throw Error('Owner Development configuration unavailable');
 const adapter=new DeveloperAdapter({directory:c.accountingDirectory,executionContext:'owner-local'});
 const server=prepareOwnerHTTPS({tls:{key:await privateBytes(c.tlsKeyFile),cert:await privateBytes(c.tlsCertificateFile)},developmentApproved:true,developmentProjectRef:c.developmentProjectRef,approval:c.liveProviderDeliveryEnabled===true?c.approval:null,ownerId:c.ownerId,installationPublicKey:c.installationPublicKey,verifyMember:developmentMemberVerifier({publishableKey:c.developmentPublishableKey}),adapter});
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(c.port,c.listenHost,resolve);});
 const stop=()=>{adapter.bearer=null;adapter.expiresAt=0;server.close();server.closeAllConnections();};
 process.once('SIGINT',stop);process.once('SIGTERM',stop);
 server.once('close',()=>{process.removeListener('SIGINT',stop);process.removeListener('SIGTERM',stop);});
 return server;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 if(process.argv[2]!=='--start-owner-approved-development-listener'||!process.argv[3]){process.stderr.write('Separate listener approval and private configuration required.\n');process.exitCode=1;}
 else try{await startOwnerDelivery(process.argv[3]);process.stdout.write('Owner Development HTTPS listener ready; no provider request made at startup.\n');}catch{process.stderr.write('Delivery setup unavailable; details withheld.\n');process.exitCode=1;}
}
