/* global __dirname */
// Existing hand-maintained iPhone/Watch project: no destructive Expo prebuild.
const {execFileSync}=require('node:child_process');
const fs=require('node:fs'),path=require('node:path');const {readMapsSettings}=require('../config/googleMaps.cjs');
const root=path.resolve(__dirname,'..'),keys=readMapsSettings(root);
if(!keys.ios){console.error('BLOCKED: restricted iOS Maps SDK key is not configured.');process.exitCode=1;}
else{const file=path.join(root,'ios/GoogleMaps.local.xcconfig');fs.writeFileSync(file,'SOULGOLF_GOOGLE_MAPS_IOS_KEY = '+keys.ios+'\nSOULGOLF_NATIVE_INTEGRATION_COMMIT = '+execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim()+'\n',{mode:0o600});fs.chmodSync(file,0o600);console.log('iOS private build configuration prepared; key omitted. Use -xcconfig ios/GoogleMaps.local.xcconfig for the reviewed native build.');}
