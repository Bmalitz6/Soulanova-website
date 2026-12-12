// Strict non-sensitive diagnostics only. Never copy full headers, tokens, bodies or arbitrary strings.
export function providerResponseMetadata(response){
 const contentType=/^application\/json\b/i.test(response.headers.get('content-type')??'')?'application/json':'other';
 const length=response.headers.get('content-length');const declaredBytes=length!==null&&/^\d+$/.test(length)&&Number.isSafeInteger(Number(length))&&Number(length)<=8*1024*1024?Number(length):null;
 let providerRequestId=null;for(const name of ['x-request-id','request-id','x-correlation-id','traceparent']){const value=response.headers.get(name);if(value&&/^[a-f0-9-]{8,80}$/i.test(value)){providerRequestId=value;break;}}
 return{contentType,declaredBytes,providerRequestId};
}
