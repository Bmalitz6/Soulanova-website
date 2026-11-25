// Executes real hero/ring JSX with missing-data fixtures only. No health/auth/storage/network calls.
import fs from 'node:fs';
import ts from 'typescript';
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url);
const actualReact=require('react');
const React={...actualReact,useState:initial=>[typeof initial==='function'?initial():initial,()=>{}],useEffect:()=>{}};
const native={StyleSheet:{create:x=>x},AppState:{currentState:'active'}};
for(const name of ['ImageBackground','Text','TouchableOpacity','View'])native[name]=name;
let nutritionFixture={ready:false,totals:null,diaryReadAt:null,goals:null,goalLabel:'No saved active goal',visible:true,toggleVisibility:async()=>{}};
function NutritionSummaryFixture(){return null;}
export function setNutritionFixture(value){nutritionFixture=value;}
function load(name,stubs){const module={exports:{}};const s=ts.transpileModule(fs.readFileSync(new URL('../../'+name,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React,esModuleInterop:true}}).outputText;new Function('require','module','exports',s)(id=>{if(id==='react')return{__esModule:true,default:React,...React};if(id==='react-native')return native;if(id in stubs)return stubs[id];throw Error('Unexpected hero fixture dependency '+id);},module,module.exports);return module.exports;}
const rings=load('ActivityRings.tsx',{'react-native-svg':{__esModule:true,default:'svg',Circle:'circle'}}).default;
const goals={movement:500,exercise:30,stand:12,steps:8000};
const reading={date:'2026-11-14',activeCalories:null,exerciseMinutes:null,standHours:null};
const hero=load('HomeHero.tsx',{
 'expo-linear-gradient':{LinearGradient:'LinearGradient'},
 '@react-native-async-storage/async-storage':{},
 './ActivityRings':{__esModule:true,default:rings},
 './useDashboardHealth':{useDashboardHealth:()=>({available:false,requested:false,loading:false,refresh:async()=>{},data:{summaries:[]}})},
 './dashboardActivity':{activityDateKey:()=>reading.date},
 './activityRingPresentation':{activityRingGoals:()=>goals,activityRingReadings:()=>reading,activityRingDescription:()=> 'Movement, Exercise and Stand readings unavailable.'},
 './dashboardPreferences':{defaultDashboardPreferences:()=>({goals:{}}),loadDashboardPreferences:async()=>({goals:{}})},
 './soulfuel/useMemberNutritionSummary':{useMemberNutritionSummary:()=>nutritionFixture},
 './soulfuel/TodaysNutritionSummary':{TodaysNutritionSummary:NutritionSummaryFixture},
});
export const HomeHero=hero.default;
export const photoURL=hero.HOME_HERO_PHOTO;
export function nodes(n){if(!n||typeof n!=='object')return[];return[n,...[n.props?.children].flat(Infinity).flatMap(nodes)];}
export function text(n){if(n===null||n===undefined||typeof n==='boolean')return'';if(typeof n==='string'||typeof n==='number')return String(n);return[n.props?.children].flat(Infinity).map(text).join('');}
export function expanded(n){if(Array.isArray(n))return n.map(expanded);if(!n||typeof n!=='object')return n;if(typeof n.type==='function')return expanded(n.type(n.props));return{type:n.type,props:{...n.props,children:[n.props?.children].flat(Infinity).map(expanded)}};}
