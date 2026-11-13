export type SoulWalkRow = {id:string;user_id:string;[key:string]:unknown};
type DbError = {code?:string;message?:string;name?:string};
type SaveApi = {
  currentUser:()=>Promise<{id:string}|null>;
  insert:(row:SoulWalkRow,signal:AbortSignal)=>Promise<{error:DbError|null}>;
  findById:(id:string,userId:string)=>Promise<{id:string;user_id:string}|null>;
};

const productionSupabaseProjectRef='dscbavbnlubfmfhudqwy';

/** Local dev writes require an explicit test flag and a matching non-production project ref. */
export function isIsolatedSoulWalkTestWritesEnabled(input:{
  development:boolean;
  enabled:string|undefined;
  supabaseUrl:string|undefined;
  expectedTestProjectRef:string|undefined;
}):boolean {
  if(!input.development||input.enabled!=='true'||!input.supabaseUrl||!input.expectedTestProjectRef)return false;
  if(input.expectedTestProjectRef===productionSupabaseProjectRef)return false;
  try {
    const url=new URL(input.supabaseUrl);
    return url.protocol==='https:'&&url.hostname===`${input.expectedTestProjectRef}.supabase.co`;
  } catch { return false; }
}

export type SoulWalkSaveFlowResult = 'saved' | 'failed';
export type SoulWalkSaveFlowCallbacks = {
  setSaving:(value:boolean)=>void;
  onInserted:()=>boolean|void;
  onInsertFailed:(error:unknown)=>void;
  onHistoryRefreshFailed:()=>void;
};

/** Keep persistence status separate from the optional history refresh. */
export async function saveSoulWalkThenRefresh(
  persist:()=>Promise<void>,
  refreshHistory:()=>Promise<boolean|void>,
  callbacks:SoulWalkSaveFlowCallbacks
):Promise<SoulWalkSaveFlowResult> {
  callbacks.setSaving(true);
  try {
    await persist();
  } catch(error) {
    try { callbacks.onInsertFailed(error); }
    finally { callbacks.setSaving(false); }
    return 'failed';
  }

  let refreshAllowed=true;
  try { refreshAllowed=callbacks.onInserted()!==false; }
  finally { callbacks.setSaving(false); }

  if(refreshAllowed){
    try {
      if(await refreshHistory()===false)callbacks.onHistoryRefreshFailed();
    } catch {
      callbacks.onHistoryRefreshFailed();
    }
  }
  return 'saved';
}

export function soulWalkSaveErrorMessage(error:unknown):string {
  const detail=typeof error==='object'&&error!==null&&'message'in error
    ?String((error as {message?:unknown}).message??'')
    :String(error??'');
  const code=typeof error==='object'&&error!==null&&'code'in error
    ?String((error as {code?:unknown}).code??'')
    :'';
  const status=typeof error==='object'&&error!==null&&'status'in error
    ?Number((error as {status?:unknown}).status)
    :0;
  const name=error instanceof Error?error.name:'';
  if(status===401||/jwt expired|invalid.{0,15}token|not authenticated|sign in|account changed/i.test(detail))
    return 'Your sign-in is missing or expired. Sign in again to save this walk; your entered readings are still available.';
  if(status===403||code==='42501')
    return 'Supabase denied this walk insert. Your entered readings are still available; account permissions need review.';
  if(code==='PGRST204'||code==='42703')
    return 'The SoulWalk table is missing a field required for this walk. Your entered readings are still available; database schema needs review.';
  if(name==='AbortError'||error instanceof TypeError||/network|failed to fetch|connection|timed out|outcome is unconfirmed/i.test(detail))
    return 'The connection failed or timed out before the save was confirmed. Your readings are still available; retrying uses the same walk ID.';
  return 'Could not save this walk. Your entered readings are still available; please retry or try again when connected.';
}

export function createSoulWalkSessionId():string {
  if(globalThis.crypto?.randomUUID)return globalThis.crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{
    const r=Math.floor(Math.random()*16);
    return(c==='x'?r:(r&3)|8).toString(16);
  });
}

/** Insert one owned row. Repeating the same row ID resolves uncertain network
 * outcomes by checking that exact ID under the same account. */
export async function insertSoulWalkOnce(row:SoulWalkRow,expectedUserId:string,api:SaveApi,timeoutMs=12000):Promise<void> {
  const user=await api.currentUser();
  if(!user||user.id!==expectedUserId||row.user_id!==expectedUserId)
    throw new Error('Your account changed. Sign in to the account that started this walk.');

  const controller=new AbortController();
  let timeout:ReturnType<typeof setTimeout>;
  try {
    const result=await Promise.race([
      api.insert(row,controller.signal),
      new Promise<never>((_resolve,reject)=>{timeout=setTimeout(()=>{controller.abort();const e=new Error('Save outcome is unconfirmed. Retry this same walk; its stable ID prevents duplicates.');e.name='AbortError';reject(e);},timeoutMs);})
    ]);
    clearTimeout(timeout!);
    if(!result.error)return;
    if(result.error.code!=='23505')throw result.error;
    let existing:{id:string;user_id:string}|null;
    try{existing=await api.findById(row.id,expectedUserId)}catch{
      throw new Error('The save may have completed, but could not be confirmed. Retry this same walk; its stable ID prevents duplicates.');
    }
    if(existing?.id===row.id&&existing.user_id===expectedUserId)return;
    throw result.error;
  } catch(error) {
    clearTimeout(timeout!);
    if(error instanceof Error&&(error.name==='AbortError'||error.name==='TypeError'))
      throw new Error('Save outcome is unconfirmed. Retry this same walk; its stable ID prevents duplicates.');
    throw error;
  }
}
