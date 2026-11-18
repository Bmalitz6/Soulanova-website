/* global __dirname */
const {readMapsSettings}=require('./config/googleMaps.cjs');
module.exports=({config})=>{
 const keys=readMapsSettings(__dirname);
 return{...config,android:{...config.android,package:config.android?.package??'com.soulanova.wellness'},plugins:[...(config.plugins??[]),['react-native-maps',{
 ...(keys.ios?{iosGoogleMapsApiKey:keys.ios}:{}),...(keys.android?{androidGoogleMapsApiKey:keys.android}:{})
 }]],extra:{...config.extra,soulGolfGoogleMaps:{androidConfigured:!!keys.android}}};
};
