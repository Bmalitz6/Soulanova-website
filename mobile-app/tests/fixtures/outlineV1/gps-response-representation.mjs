import {Buffer} from 'node:buffer'; // Explicit Node-only parity fixture import.
// Offline only. Provider behavior: golf-data/golf b4403e4, src/presentation.ts.
// No HTTP, filesystem, credentials or payload logging. Visitor must return diagnostics only.
import {gunzipSync} from 'node:zlib';
import {TextDecoder} from 'node:util';
export const GEOMETRY_LIMITS=Object.freeze({base64Characters:8*1024*1024,compressedBytes:6*1024*1024,decodedBytes:16*1024*1024,items:2000});
const record=x=>x!==null && typeof x==='object' && !Array.isArray(x);
export const gpsItemsState=raw=>raw?.gpsItems===null?'null':Array.isArray(raw?.gpsItems)?'array':'missing-or-invalid';

export function withGPSRepresentation(raw,visit) {
  const has=record(raw) && Object.hasOwn(raw,'data');
  const data=has?raw.data:undefined;
  const dataFieldState=!has?'absent':data===null?'null':typeof data==='string'?(data.length?'nonempty-string':'empty-string'):'invalid-type';
  const representation={version:1,gpsItemsState:gpsItemsState(raw),dataFieldState,source:'gpsItems',decodeStatus:'not-needed',errorCode:null,compressedBytes:null,decodedBytes:null,decodedItems:null,dualRepresentation:Array.isArray(raw?.gpsItems) && raw.gpsItems.length>0 && dataFieldState==='nonempty-string'};
  if(!has || data===null || data==='') return visit(raw,representation);
  let compressed,unpacked,text,items;
  let errorCode=null;
  try {
    representation.source='compressed-data';
    if(typeof data!=='string') errorCode='COMPRESSED_DATA_TYPE';
    else if(data.length>GEOMETRY_LIMITS.base64Characters) errorCode='BASE64_INPUT_LIMIT';
    // Accept standard padded or unpadded base64; reject whitespace, URL alphabet and
    // noncanonical pad bits rather than Buffer.from's permissive silent repairs.
    else if(!/^[A-Za-z0-9+/]+={0,2}$/.test(data) || data.length%4===1 || (data.includes('=') && data.length%4!==0)) errorCode='INVALID_BASE64';
    else {
      compressed=Buffer.from(data,'base64');
      representation.compressedBytes=compressed.length;
      if(compressed.toString('base64').replace(/=+$/,'')!==data.replace(/=+$/,'')) errorCode='INVALID_BASE64';
      else if(compressed.length>GEOMETRY_LIMITS.compressedBytes) errorCode='COMPRESSED_INPUT_LIMIT';
      else {
        try {unpacked=gunzipSync(compressed,{maxOutputLength:GEOMETRY_LIMITS.decodedBytes});}
        catch(e) {errorCode=e?.code==='ERR_BUFFER_TOO_LARGE'?'DECOMPRESSED_OUTPUT_LIMIT':'INVALID_GZIP';}
        if(!errorCode) {
          representation.decodedBytes=unpacked.length;
          try {text=new TextDecoder('utf-8',{fatal:true}).decode(unpacked);}
          catch {errorCode='INVALID_GEOMETRY_UTF8';}
          if(!errorCode) {
            try {items=JSON.parse(text);} catch {errorCode='INVALID_GEOMETRY_JSON';}
            if(!errorCode && !Array.isArray(items)) errorCode='DECODED_GEOMETRY_NOT_ARRAY';
            if(!errorCode && items.length>GEOMETRY_LIMITS.items) errorCode='DECODED_ITEM_LIMIT';
          }
        }
      }
    }
    if(errorCode) {
      // Fail closed: malformed data cannot silently fall back to a different source.
      representation.decodeStatus='rejected';representation.errorCode=errorCode;
      return visit(record(raw)?{...raw,gpsItems:null}:raw,representation);
    }
    representation.decodeStatus='decoded';representation.decodedItems=items.length;
    // Provider precedence: a successfully decoded data array supersedes gpsItems.
    // Never merge arrays, infer hole IDs or repair coordinates/rings.
    return visit({...raw,gpsItems:items},representation);
  } finally {
    compressed?.fill(0);unpacked?.fill(0);compressed=unpacked=text=items=null;
    // JS strings/objects are garbage-collected; immediate secure erasure is not promised.
  }
}
