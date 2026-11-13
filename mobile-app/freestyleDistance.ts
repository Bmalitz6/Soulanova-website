export type FreestyleDistanceSource='watch'|'gps'|'health'|'none';
export type FreestyleDistance={miles:number|null;source:FreestyleDistanceSource;label:string;storageSource:'gps'|'health'|'none'};

const validMiles=(value:number|null|undefined):value is number=>typeof value==='number'&&Number.isFinite(value)&&value>=0;

/** Select one authoritative distance source; never combine Watch and phone GPS totals. */
export function selectFreestyleDistance(input:{
  currentSessionId:string;
  watchSessionId:string|null;
  watchState:string|null;
  watchMiles:number|null|undefined;
  gpsEnabled:boolean;
  gpsMiles:number|null|undefined;
  healthMiles:number|null|undefined;
}):FreestyleDistance{
  const watchStates=new Set(['starting','active','pausing','paused','resuming','finishing','completed']);
  if(input.watchSessionId===input.currentSessionId&&input.watchState&&watchStates.has(input.watchState)){
    return {miles:validMiles(input.watchMiles)?input.watchMiles:null,source:'watch',label:'Apple Watch',storageSource:'health'};
  }
  if(input.gpsEnabled&&validMiles(input.gpsMiles))
    return {miles:input.gpsMiles,source:'gps',label:'iPhone GPS',storageSource:'gps'};
  if(validMiles(input.healthMiles))
    return {miles:input.healthMiles,source:'health',label:'Apple Health',storageSource:'health'};
  return {miles:null,source:'none',label:'Unavailable',storageSource:'none'};
}
