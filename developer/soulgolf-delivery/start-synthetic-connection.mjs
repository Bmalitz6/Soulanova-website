// Deployment preparation only; no side effects when imported. Never reads provider credentials.
import {readFile,lstat} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {prepareSyntheticHTTPS} from './synthetic-connection.mjs';
import {developmentMemberVerifier} from './owner-delivery.mjs';
import {readOwnerOnly} from './prepare-development-config.mjs';
import {createHash} from 'node:crypto';
export async function startSyntheticConnection(configPath){
 const c=JSON.parse(await readOwnerOnly(configPath));
 const fields=new Set(['mode','developmentProjectRef','liveProviderDeliveryEnabled','ownerId','developmentPublishableKey','listenHost','port','directory','tlsKeyFile','tlsCertificateFile','pairingCodeHash','pairingUntil']);
 if(Object.keys(c).some(k=>!fields.has(k)))throw Error('Unexpected synthetic configuration');
 if(c.mode!=='synthetic-connection-only'||c.developmentProjectRef!=='rhkaerduobytsmezllpe'||c.liveProviderDeliveryEnabled!==false||!c.ownerId||!c.developmentPublishableKey||!c.listenHost||!Number.isInteger(c.port)||c.port!==443&&!(c.port>=1024&&c.port<=65535)||process.env.NODE_TLS_REJECT_UNAUTHORIZED==='0')throw Error('Synthetic Development setup unavailable');
 if(['activeToken','clientId','credentials','approval','providerToken'].some(k=>k in c))throw Error('Provider configuration forbidden in synthetic service');
 const fixtureBytes=await readFile(new URL('./synthetic-course.json',import.meta.url));const receipt=JSON.parse(await readFile(new URL('./deployment/synthetic-fixture-source.json',import.meta.url),'utf8'));
 if(createHash('sha256').update(fixtureBytes).digest('hex')!==receipt.fixtureSHA256)throw Error('Synthetic fixture integrity unavailable');
 const directory=await lstat(c.directory);if(!directory.isDirectory()||directory.isSymbolicLink()||(directory.mode&0o077)||directory.uid!==process.getuid())throw Error('Private state required');
 const server=prepareSyntheticHTTPS({tls:{key:await readOwnerOnly(c.tlsKeyFile),cert:await readOwnerOnly(c.tlsCertificateFile)},...c,fixture:JSON.parse(fixtureBytes),verifyMember:developmentMemberVerifier({publishableKey:c.developmentPublishableKey})});
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(c.port,c.listenHost,resolve);});
 const stop=()=>{server.close();server.closeAllConnections();};process.once('SIGINT',stop);process.once('SIGTERM',stop);server.once('close',()=>{process.removeListener('SIGINT',stop);process.removeListener('SIGTERM',stop);});return server;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){if(process.argv[2]!=='--start-owner-approved-synthetic-service'||!process.argv[3]){process.stderr.write('Separate deployment authorization required.\n');process.exitCode=1;}else try{await startSyntheticConnection(process.argv[3]);process.stdout.write('Synthetic-only HTTPS service started; provider delivery absent.\n');}catch{process.stderr.write('Synthetic setup unavailable; details withheld.\n');process.exitCode=1;}}
