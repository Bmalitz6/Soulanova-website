const fs=require('node:fs'),path=require('node:path');
function readMapsSettings(root,env=process.env){
 const file=path.join(root,'.env.google-maps.local');let local={};
 if(fs.existsSync(file)){
  const mode=fs.statSync(file).mode&0o777;if(mode!==0o600)throw Error('Google Maps local configuration must have permission 0600.');
  for(const line of fs.readFileSync(file,'utf8').split(/\r?\n/)){const m=line.match(/^\s*(GOOGLE_MAPS_IOS_API_KEY|GOOGLE_MAPS_ANDROID_API_KEY)\s*=\s*["']?([A-Za-z0-9_-]*)["']?\s*$/);if(m)local[m[1]]=m[2];}
 }
 const get=name=>{const v=env[name]??local[name]??'';if(v&&!/^AIza[A-Za-z0-9_-]{35}$/.test(v))throw Error('Invalid Google Maps API key format; value omitted.');return v;};
 return{ios:get('GOOGLE_MAPS_IOS_API_KEY'),android:get('GOOGLE_MAPS_ANDROID_API_KEY')};
}
module.exports={readMapsSettings};
