// Executes real hero/ring JSX with missing-data fixtures only. No health/auth/storage/network calls.
import fs from 'node:fs';
import ts from 'typescript';
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url);
const actualReact=require('react');
const React={...actualReact,useState:initial=>[typeof initial==='function'?initial():initial,()=>{}],useEffect:()=>{}};
const native={StyleSheet:{create:x=>x},AppState:{currentState:'active'},Platform:{OS:'ios'}};
for(const name of ['ImageBackground','Modal','SafeAreaView','ScrollView','Text','TouchableOpacity','View'])native[name]=name;
let nutritionFixture={ready:false,totals:null,diaryReadAt:null,goals:null,goalLabel:'No saved active goal',visible:true,toggleVisibility:async()=>{}};
function NutritionSummaryFixture(){return null;}
export function setNutritionFixture(value){nutritionFixture=value;}
export function setHealthFixture(platform,value){native.Platform.OS=platform;healthFixture=value??emptyHealth;}
function load(name,stubs){const module={exports:{}};const s=ts.transpileModule(fs.readFileSync(new URL('../../'+name,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React,esModuleInterop:true}}).outputText;new Function('require','module','exports',s)(id=>{if(id==='react')return{__esModule:true,default:React,...React};if(id==='react-native')return native;if(id in stubs)return stubs[id];throw Error('Unexpected hero fixture dependency '+id);},module,module.exports);return module.exports;}
const activity=load('activityRingPresentation.ts',{});
const rings=load('ActivityRings.tsx',{'react-native-svg':{__esModule:true,default:'svg',Circle:'circle'},'./activityRingPresentation':activity}).default;
const tutorial=load('SoulanovaTutorial.tsx',{'@expo/vector-icons':{Ionicons:'Icon'},'./design/tokens':load('design/tokens.ts',{})});
const date='2026-11-14';
const emptyHealth={available:false,requested:false,loading:false,refresh:async()=>{},data:{dayKey:date,summaries:[],calories:null,exercise:null,stand:null,steps:null}};
let healthFixture=emptyHealth;
const hero=load('HomeHero.tsx',{
 'expo-linear-gradient':{LinearGradient:'LinearGradient'},
 '@react-native-async-storage/async-storage':{},
 './ActivityRings':{__esModule:true,default:rings},
 './useDashboardHealth':{useDashboardHealth:()=>healthFixture},
 './dashboardActivity':{activityDateKey:()=>date},
 './activityRingPresentation':activity,
 './dashboardPreferences':{defaultDashboardPreferences:()=>({goals:{},rings:true}),loadDashboardPreferences:async()=>({goals:{},rings:true})},
 './soulfuel/useMemberNutritionSummary':{useMemberNutritionSummary:()=>nutritionFixture},
 './soulfuel/TodaysNutritionSummary':{TodaysNutritionSummary:NutritionSummaryFixture},
 './SoulanovaTutorial':tutorial,
});
export const HomeHero=hero.default;
export const photoURL=hero.HOME_HERO_PHOTO;
export function nodes(n){if(!n||typeof n!=='object')return[];return[n,...[n.props?.children].flat(Infinity).flatMap(nodes)];}
export function text(n){if(n===null||n===undefined||typeof n==='boolean')return'';if(typeof n==='string'||typeof n==='number')return String(n);return[n.props?.children].flat(Infinity).map(text).join('');}
export function expanded(n){if(Array.isArray(n))return n.map(expanded);if(!n||typeof n!=='object')return n;if(typeof n.type==='function')return expanded(n.type(n.props));return{type:n.type,props:{...n.props,children:[n.props?.children].flat(Infinity).map(expanded)}};}
