/* global __dirname */
const {readMapsSettings}=require('./config/googleMaps.cjs');
const {assertReleaseSupabaseConfiguration}=require('./config/supabaseReleaseConfig.cjs');
const {execFileSync}=require('node:child_process');

function sourceCommit(){
 const injected=process.env.EXPO_PUBLIC_SOURCE_COMMIT||process.env.SOULGOLF_NATIVE_INTEGRATION_COMMIT||process.env.EAS_BUILD_GIT_COMMIT_HASH;
 if(injected)return injected;
 try{
  const dirty=execFileSync('git',['status','--porcelain','--untracked-files=normal'],{cwd:__dirname,encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();
  if(dirty)return null;
  return execFileSync('git',['rev-parse','HEAD'],{cwd:__dirname,encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim()||null;
 }
 catch{return null;}
}

module.exports=({config})=>{
 assertReleaseSupabaseConfiguration(process.env);
 if(process.env.EXPO_PUBLIC_APPLE_MEMBERSHIP_ENABLED==='true'&&
   !/^appl_[A-Za-z0-9]+$/.test(process.env.EXPO_PUBLIC_REVENUECAT_APPLE_API_KEY||'')){
  throw Error('Apple membership checkout requires the configured public RevenueCat App Store SDK key.');
 }
 const keys=readMapsSettings(__dirname);
 const androidVersion=process.env.SOULANOVA_ANDROID_VERSION_CODE;
 if(androidVersion&&!/^[1-9]\d{0,8}$/.test(androidVersion)){
  throw Error('Android version code must be a positive integer with up to nine digits.');
 }
 const buildMetadata={
  environment:process.env.EXPO_PUBLIC_BUILD_ENVIRONMENT||process.env.EAS_BUILD_PROFILE||(process.env.SOULGOLF_NATIVE_INTEGRATION_COMMIT?'Development · owner field':process.env.NODE_ENV||null),
  sourceCommit:sourceCommit(),
  buildDate:process.env.EXPO_PUBLIC_BUILD_DATE||new Date().toISOString(),
 };
 return{...config,android:{...config.android,package:config.android?.package??'com.soulanova.wellness',
  ...(androidVersion?{versionCode:Number(androidVersion)}:{})},plugins:[...(config.plugins??[]),['react-native-maps',{
 ...(keys.ios?{iosGoogleMapsApiKey:keys.ios}:{}),...(keys.android?{androidGoogleMapsApiKey:keys.android}:{})
 }]],extra:{...config.extra,soulGolfGoogleMaps:{androidConfigured:!!keys.android},soulanovaBuildMetadata:buildMetadata}};
};
