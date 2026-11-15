import type{WatchDeliveryResult}from'./watchDemo';
// Bounded wait, never a retry or a claim that a timed-out message was rejected.
export async function boundedWatchReply(send:()=>Promise<WatchDeliveryResult>,expiresAt:number,now=Date.now,limit=8000):Promise<WatchDeliveryResult>{
 if(expiresAt<=now())return{accepted:false,reason:'round-expired'};
 let timer:ReturnType<typeof setTimeout>|undefined;
 try{return await Promise.race([send().catch(()=>({accepted:false,reason:'message-delivery-failed'})),new Promise<WatchDeliveryResult>(resolve=>{timer=setTimeout(()=>resolve({accepted:false,reason:expiresAt<=now()?'round-expired':'watch-ack-timeout'}),Math.min(limit,Math.max(0,expiresAt-now())));})]);}
 finally{if(timer)clearTimeout(timer);}
}
