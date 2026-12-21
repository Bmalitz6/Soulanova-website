const {getDefaultConfig}=require('expo/metro-config');
const {existsSync,readFileSync}=require('node:fs');
const {join}=require('node:path');
const {spawnSync}=require('node:child_process');

const config=getDefaultConfig(__dirname);
const nationalMode=process.env.EXPO_PUBLIC_SOULGOLF_NATIONAL_MODE;
const channel=process.env.EXPO_PUBLIC_SOULANOVA_CHANNEL;
const internalChannel=channel==='v2-internal-testflight';
const externalChannel=channel==='v2-external-testflight';
const productionV2=channel==='production'&&process.env.EXPO_PUBLIC_SOULANOVA_V2_RELEASE==='true';
if(nationalMode==='bundled-test'&&!internalChannel){
  throw Error('The private course snapshot requires the V2 internal TestFlight channel.');
}
if(nationalMode==='hosted-test'){
 if(!internalChannel&&!externalChannel)throw Error('The hosted V2 catalogue requires an explicit TestFlight channel.');
 if(process.env.EXPO_PUBLIC_SOULGOLF_NATIONAL_ORIGIN!=='https://rhkaerduobytsmezllpe.supabase.co')throw Error('The hosted V2 course service must use the isolated Development endpoint.');
}
if(nationalMode==='hosted-live'){
 if(!productionV2)throw Error('The hosted public V2 catalogue requires the explicit Production V2 release.');
 if(process.env.EXPO_PUBLIC_SOULGOLF_NATIONAL_ORIGIN!=='https://rhkaerduobytsmezllpe.supabase.co')throw Error('The hosted V2 course service must use the isolated member content endpoint.');
}
// The external beta resolves the tracked empty data stubs. Only the internal
// distribution configuration can substitute the generated private files.
const aliases={};
if(internalChannel&&(nationalMode==='bundled-test'||nationalMode==='hosted-test')){
 const privateDirectory=join(__dirname,'.expo','national-testflight');
 Object.assign(aliases,{
  './data/nationalCourseSnapshot.json':join(privateDirectory,'nationalCourseSnapshot.json'),
  './data/v2RouteCatalog.json':join(privateDirectory,'v2RouteCatalog.json'),
 });
 for(const file of Object.values(aliases)){
  if(!existsSync(file))throw Error('The private V2 TestFlight course snapshot is missing.');
 }
}

// Keep the approved master assets intact and package the receiver-compatible
// playback copies in the V2 builds.
if(internalChannel||externalChannel||productionV2){
 const result=spawnSync(process.execPath,[join(__dirname,'tools','prepare-strength-airplay-media.mjs')],{cwd:__dirname,stdio:'inherit'});
 if(result.status!==0)throw Error('Unable to prepare verified V2 strength playback assets.');
 const mediaDirectory=join(__dirname,'.expo','strength-airplay');
 const manifest=JSON.parse(readFileSync(join(mediaDirectory,'manifest.json'),'utf8'));
 for(const entry of manifest.entries){
  aliases['./assets/strength/'+entry.filename]=join(mediaDirectory,entry.filename);
 }
}
if(Object.keys(aliases).length){
 config.resolver.resolveRequest=(context,moduleName,platform)=>context.resolveRequest(context,aliases[moduleName]??moduleName,platform);
}

module.exports=config;
