// Trusted host-side member verification; no STRACKA authentication or payload handling.
// Loaded only by reviewed owner launcher. Member tokens stay in RAM and are never logged.
export const DEVELOPMENT_USER_URL='https://rhkaerduobytsmezllpe.supabase.co/auth/v1/user';
export function createSupabaseVerifier({publicAnonKey,fetcher=fetch}){
  if(typeof publicAnonKey!=='string'||!publicAnonKey||/[\r\n]/.test(publicAnonKey))throw Error('DEVELOPMENT_PUBLIC_KEY_REQUIRED');
  let role=null;try{role=JSON.parse(Buffer.from(publicAnonKey.split('.')[1]??'','base64url').toString('utf8')).role;}catch{}
  // Classification only, never authentication by decoded JWT claims. Server verifies member.
  if(!publicAnonKey.startsWith('sb_publishable_')&&!publicAnonKey.startsWith('SYNTHETIC-')&&role!=='anon')throw Error('PUBLIC_ANON_OR_PUBLISHABLE_KEY_REQUIRED');
  return async token=>{
    let response;const chunks=[];
    try{
      response=await fetcher(DEVELOPMENT_USER_URL,{method:'GET',headers:{apikey:publicAnonKey,Authorization:'Bearer '+token,Accept:'application/json'},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(5000)});
      if(response.status!==200||!/^application\/json\b/i.test(response.headers.get('content-type')??''))return null;
      let bytes=0;for await(const chunk of response.body){bytes+=chunk.byteLength;if(bytes>65536)return null;chunks.push(Buffer.from(chunk));}
      const data=JSON.parse(Buffer.concat(chunks).toString('utf8'));
      return typeof data.id==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(data.id)?{id:data.id}:null;
    }catch{return null;}
    finally{for(const b of chunks)b.fill(0);try{await response?.body?.cancel();}catch{}}
  };
}
export function createOwnerMemberBinding({grant,verifyAccessToken,verifyDeviceEnrollment=null,now=Date.now}){
  const entries=new WeakMap();let last=now();
  const timely=()=>{const time=now();if(time<last)return false;last=time;return time<Math.min(grant.expiresAt,grant.displayUntil);};
  const deviceCurrent=async()=>grant.developmentPolicyVersion!==2||typeof verifyDeviceEnrollment==='function'&&await verifyDeviceEnrollment(grant,now())===true;
  const isCurrent=async binding=>{
    const e=entries.get(binding);if(!e||!e.active||!timely()||!await deviceCurrent())return false;
    if(now()-e.checkedAt<1000)return true;
    const user=await verifyAccessToken(e.token);
    if(!e.active||user?.id!==grant.memberScope||!timely()||!await deviceCurrent())return false;
    e.checkedAt=now();return true;
  };
  const authorize=async(req,scope)=>{
    if(!timely()||!await deviceCurrent()||scope.grantId!==grant.grantId||scope.publicId!==grant.publicId||JSON.stringify(scope.selection)!==JSON.stringify(grant.selection))return null;
    const value=req.headers.authorization;
    if(typeof value!=='string'||value.length>16400||!/^Bearer [^\s]+$/.test(value))return null;
    const token=value.slice(7);const user=await verifyAccessToken(token);
    if(user?.id!==grant.memberScope||!timely()||!await deviceCurrent())return null;
    const binding={authorized:true,memberScope:user.id,installationScope:grant.installationScope,grantId:grant.grantId,expiresAt:Math.min(grant.expiresAt,grant.displayUntil)};
    entries.set(binding,{token,active:true,checkedAt:now()});return binding;
  };
  const releaseBinding=binding=>{const e=entries.get(binding);if(e){e.active=false;e.token='';entries.delete(binding);}};
  const subscribeRevocation=(binding,abort)=>{
    let stopped=false,busy=false;const timer=setInterval(async()=>{if(stopped||busy)return;busy=true;try{if(!await isCurrent(binding))abort();}catch{abort();}finally{busy=false;}},1000);timer.unref?.();
    return()=>{stopped=true;clearInterval(timer);releaseBinding(binding);};
  };
  return {authorize,isCurrent,subscribeRevocation,releaseBinding};
}
// Launcher-compatible reviewed factory; uses a Development public anon key, NEVER service_role.
export function createHostServices(grant){return createOwnerMemberBinding({grant,verifyAccessToken:createSupabaseVerifier({publicAnonKey:process.env.SOULGOLF_DEVELOPMENT_ANON_KEY})});}
