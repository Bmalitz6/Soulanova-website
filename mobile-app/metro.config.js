const {getDefaultConfig}=require('expo/metro-config');
const {existsSync}=require('node:fs');
const {join}=require('node:path');

const config=getDefaultConfig(__dirname);
const nationalMode=process.env.EXPO_PUBLIC_SOULGOLF_NATIONAL_MODE;
const internalSnapshot=nationalMode==='bundled-test'||nationalMode==='hosted-test';
if(internalSnapshot){
 if(process.env.EXPO_PUBLIC_SOULANOVA_CHANNEL!=='v2-internal-testflight'){
  throw Error('The private course snapshot requires the V2 internal TestFlight channel.');
 }
 if(nationalMode==='hosted-test'&&process.env.EXPO_PUBLIC_SOULGOLF_NATIONAL_ORIGIN!=='https://rhkaerduobytsmezllpe.supabase.co'){
  throw Error('The V2 internal course service must use the isolated Development endpoint.');
 }
 const privateDirectory=join(__dirname,'.expo','national-testflight');
 const aliases={
  './data/nationalCourseSnapshot.json':join(privateDirectory,'nationalCourseSnapshot.json'),
  './data/v2RouteCatalog.json':join(privateDirectory,'v2RouteCatalog.json'),
 };
 for(const file of Object.values(aliases)){
  if(!existsSync(file))throw Error('The private V2 TestFlight course snapshot is missing.');
 }
 config.resolver.resolveRequest=(context,moduleName,platform)=>context.resolveRequest(context,aliases[moduleName]??moduleName,platform);
}

module.exports=config;
