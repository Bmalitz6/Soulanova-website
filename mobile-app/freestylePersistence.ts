/** Auth reads wait for Supabase's persisted-session initialization. Never invent a session. */
export class FreestyleSignInRequired extends Error {
  constructor(){super('Sign in again to save this activity. Your completed walk is kept on this phone.');}
}
type AuthApi = {
  getSession:()=>Promise<{data:{session:{user:{id:string}}|null};error:unknown}>;
  getUser:()=>Promise<{data:{user:{id:string}|null};error:unknown}>;
};
export async function restoredFreestyleUser(auth:AuthApi):Promise<{id:string}> {
  const restored=await auth.getSession();
  if(restored.error)throw restored.error;
  if(!restored.data.session)throw new FreestyleSignInRequired();
  const verified=await auth.getUser();
  if(verified.error){
    const error=verified.error as {status?:number;name?:string};
    if(error.status===401||error.status===403||error.name==='AuthSessionMissingError'||error.name==='AuthApiError'&&error.status===400)
      throw new FreestyleSignInRequired();
    throw verified.error;
  }
  if(!verified.data.user)throw new FreestyleSignInRequired();
  return verified.data.user;
}

/** Drop a completed history read if its authenticated member/screen scope changed while awaiting I/O. */
export async function readForCurrentFreestyleMember<T>(
  isCurrent:()=>boolean,
  read:()=>Promise<T|null>
):Promise<T|null> {
  if(!isCurrent())return null;
  const result=await read();
  return isCurrent()?result:null;
}
