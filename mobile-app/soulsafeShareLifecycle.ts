export type SoulSafeShareSession = {id:string;share_token:string;expires_at:string};
export type ShareRevocation = 'revoked'|'already-ended'|'still-active'|'unverified';

type RestoreDependencies = {
  findActive:()=>Promise<SoulSafeShareSession|null>;
  cache:(session:SoulSafeShareSession)=>Promise<void>;
  clear:()=>Promise<void>;
  now?:()=>number;
};

export async function restoreSoulSafeShare(deps:RestoreDependencies):Promise<SoulSafeShareSession|null>{
  const session=await deps.findActive();
  if(!session){await deps.clear();return null;}
  if(!session.id||!Number.isFinite(Date.parse(session.expires_at)))
    throw new Error('The saved SoulSafe session could not be verified.');
  if(Date.parse(session.expires_at)<=(deps.now?.()??Date.now())){
    await deps.clear();
    return null;
  }
  await deps.cache(session);
  return session;
}

type StopDependencies = {
  load:()=>Promise<SoulSafeShareSession|null>;
  revoke:(sessionId:string,endedAt:string)=>Promise<ShareRevocation>;
  clear:()=>Promise<void>;
  now?:()=>number;
};

/** Clear a local share marker only after server revocation or expiry is verified. */
export async function stopSoulSafeShare(deps:StopDependencies):Promise<'none'|'expired'|'stopped'>{
  const session=await deps.load();
  if(!session)return 'none';
  if(!session.id||!Number.isFinite(Date.parse(session.expires_at)))
    throw new Error('The saved SoulSafe session could not be identified for safe revocation.');
  const now=deps.now?.()??Date.now();
  if(Date.parse(session.expires_at)<=now){
    await deps.clear();
    return 'expired';
  }
  const outcome=await deps.revoke(session.id,new Date(now).toISOString());
  if(outcome==='still-active')throw new Error('The server still reports live location sharing as active.');
  if(outcome==='unverified')throw new Error('The server could not confirm that live location sharing stopped.');
  await deps.clear();
  return 'stopped';
}
