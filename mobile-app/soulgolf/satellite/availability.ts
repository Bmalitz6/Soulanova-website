export function hasSatelliteMapView(platform: string, hasView: (name: string) => boolean): boolean {
 if (platform==='android') return hasView('RNMapsMapView') || hasView('AIRMap');
 if (platform==='ios') return hasView('RNMapsGoogleMapView') || hasView('AIRGoogleMap');
 return false;
}

export type SatelliteAvailability={ready:boolean;reason:string;legalNotices?:string};
export async function satelliteAvailability(platform:string,bridge:{satelliteConfiguration?:()=>Promise<{configured?:boolean;legalNotices?:string}>}|undefined,hasNativeView:boolean,androidConfigured:boolean):Promise<SatelliteAvailability>{
 if(!['ios','android'].includes(platform))return{ready:false,reason:'Satellite maps are available in the native iPhone and Android app.'};
 if(!hasNativeView)return{ready:false,reason:'Satellite viewing requires the updated Soulanova app.'};
 if(platform==='android')return{ready:androidConfigured,reason:androidConfigured?'':'Satellite maps are awaiting restricted Android key configuration.'};
 if(!bridge?.satelliteConfiguration)return{ready:false,reason:'Satellite viewing requires the updated Soulanova app.'};
 try{const result=await bridge.satelliteConfiguration();return{ready:result.configured===true,reason:result.configured===true?'':'Satellite maps are awaiting restricted iPhone key configuration.',legalNotices:typeof result.legalNotices==='string'?result.legalNotices:undefined};}catch{return{ready:false,reason:'Satellite map configuration could not be verified.'};}
}
