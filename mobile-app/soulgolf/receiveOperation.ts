// Sanitized stages only. Never include error messages, bodies or member/device identifiers.
export type ReceiveStage='prepare'|'scope'|'receive'|'parse'|'watch';
export function receiveFailure(stage:ReceiveStage,error:unknown){
 const e=error as {code?:string;httpStatus?:number}|null;
 const status=e?.code==='GOLF_DEVICE_HTTP'&&Number.isInteger(e.httpStatus)&&e.httpStatus!>=400&&e.httpStatus!<=599?` HTTP ${e.httpStatus}`:'';
 const label={prepare:'Device preparation',scope:'Delivery authorization',receive:'Course transfer',parse:'Course validation',watch:'Watch delivery'}[stage];
 return `${label} failed${status}. Enrollment is retained. No automatic provider retry.`;
}
