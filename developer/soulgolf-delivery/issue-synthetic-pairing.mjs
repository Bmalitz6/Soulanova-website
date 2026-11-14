// Owner-operated after deployment approval. Never print the pairing secret to stdout/logs.
import {randomBytes,createHash} from 'node:crypto';import {open,rename,unlink} from 'node:fs/promises';import {pathToFileURL} from 'node:url';
import {readOwnerOnly} from './prepare-development-config.mjs';
export async function issueSyntheticPairing(configPath,now=Date.now()){
 const c=JSON.parse(await readOwnerOnly(configPath));if(c.mode!=='synthetic-connection-only'||c.liveProviderDeliveryEnabled!==false||c.developmentProjectRef!=='rhkaerduobytsmezllpe')throw Error('Synthetic-only configuration required');
 const code=randomBytes(32).toString('base64url');c.pairingCodeHash=createHash('sha256').update(code).digest('hex');c.pairingUntil=now+600000;
 const temporary=configPath+'.'+randomBytes(8).toString('hex')+'.tmp';const fd=await open(temporary,'wx',0o600);try{await fd.writeFile(JSON.stringify(c,null,2)+'\n');await fd.sync();}finally{await fd.close();}
 try{await rename(temporary,configPath);}catch(e){await unlink(temporary).catch(()=>{});throw e;}return code;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){if(process.argv[2]!=='--issue-owner-pairing'||!process.argv[3]){process.stderr.write('Owner Terminal operation required.\n');process.exitCode=1;}else{let tty;try{tty=await open('/dev/tty','w');const code=await issueSyntheticPairing(process.argv[3]);await tty.write('Enter this temporary pairing code directly in the Development app (10 minutes; do not share or capture):\n'+code+'\n');}catch{process.stderr.write('Pairing preparation unavailable; values withheld.\n');process.exitCode=1;}finally{await tty?.close();}}}
