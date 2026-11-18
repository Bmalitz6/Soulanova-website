// Pure JS/typed arrays only: no Node, native activation, HTTP, storage or payload logging.
import {Inflate} from 'pako';
export const LIMITS=Object.freeze({httpBytes:8*1024*1024,base64Characters:8*1024*1024,compressedBytes:6*1024*1024,decodedBytes:16*1024*1024,items:2000,groups:32,groupPoints:256,responsePoints:50000,selectedPoints:20000});
export function fail(code:string):never{throw new Error(code);}
export function record(v:unknown):Record<string,unknown>{if(!v||typeof v!=='object'||Array.isArray(v))return fail('INVALID_OBJECT');return v as Record<string,unknown>;}
// Fatal UTF8 decoding without assuming Hermes implements TextDecoder({fatal:true}).
export function utf8(bytes:Uint8Array):string{
 const pieces:string[]=[];let part='';
 for(let i=0;i<bytes.length;){const first=bytes[i++];let cp:number,count:number,min:number;
  if(first<128){cp=first;count=0;min=0;}else if(first>=194&&first<=223){cp=first&31;count=1;min=128;}else if(first>=224&&first<=239){cp=first&15;count=2;min=2048;}else if(first>=240&&first<=244){cp=first&7;count=3;min=65536;}else return fail('INVALID_GEOMETRY_UTF8');
  if(i+count>bytes.length)return fail('INVALID_GEOMETRY_UTF8');
  for(let j=0;j<count;j++){const b=bytes[i++];if((b&192)!==128)return fail('INVALID_GEOMETRY_UTF8');cp=(cp<<6)|(b&63);}
  if(cp<min||cp>0x10ffff||(cp>=0xd800&&cp<=0xdfff))return fail('INVALID_GEOMETRY_UTF8');
  part+=String.fromCodePoint(cp);if(part.length>=4096){pieces.push(part);part='';}
 }pieces.push(part);const text=pieces.join('');return text.charCodeAt(0)===0xfeff?text.slice(1):text;
}
const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
export function base64(input:string):Uint8Array{
 if(input.length>LIMITS.base64Characters)return fail('BASE64_INPUT_LIMIT');
 if(!/^[A-Za-z0-9+/]+={0,2}$/.test(input)||input.length%4===1||(input.includes('=')&&input.length%4!==0))return fail('INVALID_BASE64');
 const text=input.replace(/=+$/,'');const size=Math.floor(text.length*6/8);
 if(size>LIMITS.compressedBytes)return fail('COMPRESSED_INPUT_LIMIT');
 const output=new Uint8Array(size);let bits=0,n=0,index=0;
 for(let i=0;i<text.length;i++){bits=(bits<<6)|alphabet.indexOf(text[i]);n+=6;if(n>=8){n-=8;output[index++]=(bits>>>n)&255;bits&=(1<<n)-1;}}
 if(bits!==0){output.fill(0);return fail('INVALID_BASE64');}return output;
}
export function gunzipBounded(input:Uint8Array):Uint8Array{
 if(input.length>LIMITS.compressedBytes)return fail('COMPRESSED_INPUT_LIMIT');
 if(input[0]!==31||input[1]!==139)return fail('INVALID_GZIP');
 const chunks:Uint8Array[]=[];let total=0;
 const stream=new Inflate({windowBits:31,chunkSize:16384});
 stream.onData=chunk=>{if(!(chunk instanceof Uint8Array))return fail('INVALID_GZIP');total+=chunk.length;if(total>LIMITS.decodedBytes){chunk.fill(0);return fail('DECOMPRESSED_OUTPUT_LIMIT');}chunks.push(chunk);};
 try{
  // One bounded input. pako emits fixed 16KiB output chunks, validates gzip CRC/ISIZE.
  // onData aborts before an oversized output can be retained/flattened.
  stream.push(input,true);
  if(stream.err||!(stream as unknown as {ended:boolean}).ended)return fail('INVALID_GZIP');
  const output=new Uint8Array(total);let offset=0;for(const chunk of chunks){output.set(chunk,offset);offset+=chunk.length;}return output;
 }catch(e){if(e instanceof Error&&e.message==='DECOMPRESSED_OUTPUT_LIMIT')throw e;return fail('INVALID_GZIP');}
 finally{for(const c of chunks)c.fill(0);}
}
function parse(bytes:Uint8Array):unknown{const text=utf8(bytes);try{return JSON.parse(text);}catch{return fail('INVALID_GEOMETRY_JSON');}}
export function decodeGPSBytes(bytes:Uint8Array):{root:Record<string,unknown>;items:unknown[];representation:'gpsItems'|'compressed-data'}{
 if(bytes.length>LIMITS.httpBytes)return fail('HTTP_INPUT_LIMIT');const root=record(parse(bytes));
 let items:unknown=root.gpsItems,representation:'gpsItems'|'compressed-data'='gpsItems';
 if(Object.hasOwn(root,'data')&&root.data!==null&&root.data!==''){
  if(typeof root.data!=='string')return fail('COMPRESSED_DATA_TYPE');representation='compressed-data';
  const compressed=base64(root.data);let unpacked:Uint8Array|undefined;
  try{unpacked=gunzipBounded(compressed);items=parse(unpacked);}finally{compressed.fill(0);unpacked?.fill(0);}
 }
 if(!Array.isArray(items))return fail('DECODED_GEOMETRY_NOT_ARRAY');
 if(items.length>LIMITS.items)return fail('DECODED_ITEM_LIMIT');
 return{root,items,representation};
}
