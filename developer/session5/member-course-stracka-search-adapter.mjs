// Server-only adapter for STRACKA's documented zero-credit course-group
// search. It intentionally has no detail/GPS methods.
const HOST='https://api.golfintelligence.com';
const AUTH_PATH='/auth/authenticateToken';
const SEARCH_PATH='/courses/searchCourseGroups';
const ID=/^[A-Za-z0-9_-]{1,150}$/;
const text=(value,max)=>typeof value==='string'&&value.length>0&&value.length<=max&&!/[\u0000-\u001f]/.test(value);

async function readJSON(response,maxBytes){
 const declared=Number(response.headers?.get?.('content-length'));
 if(Number.isFinite(declared)&&declared>maxBytes)throw Error('STRACKA_RESPONSE_BOUND');
 const raw=await response.text();
 if(Buffer.byteLength(raw)>maxBytes)throw Error('STRACKA_RESPONSE_BOUND');
 try{return JSON.parse(raw);}catch{throw Error('STRACKA_RESPONSE_INVALID');}
}

function validateSearchBody(body){
 const allowed=['keywords','rows','offset','countryCode','regionCode','gpsCoordinate','includeUSGACourseIds'];
 if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>!allowed.includes(k))||!['keywords','rows','offset','countryCode','includeUSGACourseIds'].every(k=>Object.hasOwn(body,k))||
    !text(body.keywords,100)||!Number.isInteger(body.rows)||body.rows<1||body.rows>25||body.offset!==0||
    typeof body.countryCode!=='string'||!/^[A-Z]{2}$/.test(body.countryCode)||body.includeUSGACourseIds!==false||
    (body.regionCode!==undefined&&(!text(body.regionCode,100)))||
    (body.gpsCoordinate!==undefined&&(!body.gpsCoordinate||Object.keys(body.gpsCoordinate).sort().join(',')!=='latitude,longitude'||
      !Number.isFinite(body.gpsCoordinate.latitude)||!Number.isFinite(body.gpsCoordinate.longitude)||Math.abs(body.gpsCoordinate.latitude)>90||Math.abs(body.gpsCoordinate.longitude)>180)))
   throw Error('STRACKA_SEARCH_REQUEST_INVALID');
 return body;
}

/**
 * `loadCredentials` reads the already configured owner-only server credential
 * file. The adapter keeps only its short-lived bearer in memory; it never
 * logs credential material, persists provider responses, retries, follows
 * redirects, or exposes paid detail/GPS methods.
 */
export function createMemberStrackaSearchAdapter({loadCredentials,fetcher=fetch,now=Date.now,timeoutMs=20000}={}){
 if(typeof loadCredentials!=='function'||typeof fetcher!=='function'||typeof now!=='function'||!Number.isInteger(timeoutMs)||timeoutMs<1000||timeoutMs>30000)
  throw Error('STRACKA_SEARCH_ADAPTER_DEPENDENCIES_REQUIRED');
 let bearer=null,expiresAt=0,authPromise=null;
 const request=async(path,options)=>{
  let response;try{response=await fetcher(HOST+path,{...options,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(timeoutMs)});}
  catch{throw Error('STRACKA_TRANSPORT_FAILED');}
  if(response.status===401){bearer=null;expiresAt=0;}
  if(response.status===429)throw Error('STRACKA_RATE_LIMITED');
  if(!response.ok)throw Error(`STRACKA_HTTP_${response.status}`);
  return response;
 };
 const authenticate=async()=>{
  if(bearer&&now()<expiresAt)return;
  if(authPromise)return authPromise;
  authPromise=(async()=>{
   const credentials=await loadCredentials();
   if(!text(credentials?.clientId,256)||!text(credentials?.activeToken,4096))throw Error('STRACKA_CREDENTIALS_UNAVAILABLE');
   const body=new URLSearchParams({grant_type:'client_credentials',code:credentials.activeToken,client_id:credentials.clientId}).toString();
   const response=await request(AUTH_PATH,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body});
   const data=await readJSON(response,32768);
   if(!text(data?.access_token,8192))throw Error('STRACKA_AUTH_RESPONSE_INVALID');
   const ttl=Number.isFinite(data.expires_in)&&data.expires_in>0?Math.min(data.expires_in*1000,10*60_000):5*60_000;
   bearer=data.access_token;expiresAt=now()+ttl;
  })();
  try{await authPromise;}finally{authPromise=null;}
 };
 return Object.freeze({
  async searchCourseGroups(body){
   validateSearchBody(body);await authenticate();
   const response=await request(SEARCH_PATH,{method:'POST',headers:{Authorization:`Bearer ${bearer}`,'Content-Type':'application/json'},body:JSON.stringify(body)});
   const raw=await readJSON(response,1_000_000);
   if(!raw||typeof raw!=='object')throw Error('STRACKA_SEARCH_RESPONSE_INVALID');
   return {endpoint:SEARCH_PATH,requests:1,credits:0,raw};
  },
  clear(){bearer=null;expiresAt=0;},
  get authenticatedUntil(){return expiresAt;},
 });
}

export const MEMBER_STRACKA_SEARCH_ENDPOINTS=Object.freeze({authentication:AUTH_PATH,search:SEARCH_PATH});
