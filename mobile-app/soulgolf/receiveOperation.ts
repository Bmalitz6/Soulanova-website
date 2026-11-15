// Sanitized stages only. Never include error messages, bodies or member/device identifiers.
export type ReceiveStage='prepare'|'scope'|'receive'|'parse'|'watch';
export function receiveFailure(stage:ReceiveStage,error:unknown){
 const e=error as {code?:string;httpStatus?:number}|null;
 if(e?.code==='GOLF_GRANT_EXPIRED')return 'Receive grant expired. Device enrollment remains connected. No provider request was retried.';
 if(e?.code==='GOLF_GRANT_CONSUMED')return 'Receive grant already used. Device enrollment remains connected. No provider retry.';
 if(['GOLF_GRANT_PREFLIGHT','GOLF_GRANT_UNAVAILABLE'].includes(e?.code??''))return 'Receive authorization is not ready. Device enrollment remains connected. No automatic provider retry.';
 const status=e?.code==='GOLF_DEVICE_HTTP'&&Number.isInteger(e.httpStatus)&&e.httpStatus!>=400&&e.httpStatus!<=599?` HTTP ${e.httpStatus}`:'';
 const label={prepare:'Device preparation',scope:'Delivery authorization',receive:'Course transfer',parse:'Course validation',watch:'Watch delivery'}[stage];
 return `${label} failed${status}. Enrollment is retained. No automatic provider retry.`;
}
