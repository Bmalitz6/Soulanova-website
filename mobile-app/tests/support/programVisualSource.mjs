// Source-only renderer. Effects are opt-in for tests with injected dependencies.
import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';import ts from 'typescript';
const root=fileURLToPath(new URL('../../',import.meta.url));
export function programVisualSource(width=390,height=844,readSource=file=>fs.readFileSync(path.join(root,file),'utf8'),{initialStates={},fontScale=1,timers=null,fetcher=null,env={},effects=false,supabaseBoundary=null,nativeOverrides={},asyncStorage=null,pakoBoundary=null}={}){
 const cache=new Map(),instances=new Map();
 const pendingEffects=[];
 let current;
 const sameDeps=(a,b)=>a&&b&&a.length===b.length&&a.every((value,i)=>Object.is(value,b[i]));
 const memo=(fn,deps)=>{
  if(!effects)return fn();
  const h=current,i=h.m++;
  if(!sameDeps(h.memos[i]?.deps,deps))h.memos[i]={deps,value:fn()};
  return h.memos[i].value;
 };
 const useEffect=(fn,deps)=>{
  if(!effects)return;
  const h=current,i=h.e++;
  const previous=h.effects[i];
  if(sameDeps(previous?.deps,deps))return;
  const next={deps,dispose:previous?.dispose};
  h.effects[i]=next;
  pendingEffects.push(()=>{next.dispose?.();next.dispose=fn();});
 };
 const flushEffects=()=>{
  for(const run of pendingEffects.splice(0))run();
 };
 const deny=()=>{throw Error('Side effect forbidden in source preview');};
 const useState=initial=>{const h=current,i=h.i++;if(!(i in h.values))h.values[i]=Object.hasOwn(initialStates[h.name]??{},i)?initialStates[h.name][i]:typeof initial==='function'?initial():initial;if(!h.setters[i])h.setters[i]=value=>{h.values[i]=typeof value==='function'?value(h.values[i]):value;};return[h.values[i],h.setters[i]];};
 const React={createContext:value=>({defaultValue:value,Provider:'ContextProvider'}),useContext:context=>context.defaultValue,Fragment:'Fragment',createElement:(type,props,...children)=>({type,props:{...props,children:children.length===1?children[0]:children}}),useState,useRef:v=>useState(()=>({current:v}))[0],useEffect,useMemo:memo,useCallback:(fn,deps)=>memo(()=>fn,deps),useSyncExternalStore:(_subscribe,read)=>read()};
 const native={StyleSheet:{create:x=>x,absoluteFill:{position:'absolute',inset:0}},Platform:{OS:'ios',select:items=>items.ios??items.default},useWindowDimensions:()=>({width,height,fontScale,scale:2}),PanResponder:{create:()=>({panHandlers:{}})},AppState:{currentState:'active',addEventListener:effects?()=>({remove(){}}):deny},Alert:{alert:deny},Linking:{openURL:deny},Share:{share:deny},Keyboard:{dismiss:deny},NativeModules:{},NativeEventEmitter:class{addListener(){return{remove(){}}}}};
 for(const n of ['FlatList','View','Text','Image','ImageBackground','Pressable','TouchableOpacity','ScrollView','SafeAreaView','TextInput','Switch','Modal','KeyboardAvoidingView','ActivityIndicator','StatusBar'])native[n]=n;
 Object.assign(native,nativeOverrides);
 const player={currentTime:0,duration:0,playing:false,status:'idle',pause:deny,play:deny,replace:deny,setActiveForLockScreen:deny,addListener:deny};
 const health={available:false,requested:false,loading:false,refresh:deny,request:deny,data:{summaries:[],workouts:[],steps:[],heartRates:[],latestHeartRate:null,sleep:[],bloodPressure:[],weights:[]},error:null};
 const actualBoundary={supabase:supabaseBoundary??{supabase:null,supabaseProjectUrl:''},useDashboardHealth:{useDashboardHealth:()=>health},workoutAppLifecycle:{usePauseWorkoutOnAppExit:()=>{}},ownedLocation:{},freestyleGps:{},soulsafeBackground:{},watchWorkoutBridge:{},notificationReminders:{}};
 function load(file){if(cache.has(file))return cache.get(file).exports;const module={exports:{}};cache.set(file,module);const source=ts.transpileModule(readSource(file),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React,esModuleInterop:true}}).outputText;
 const req=id=>{
  if(id==='react')return{__esModule:true,default:React,...React};if(id==='react-native')return native;
  if(id==='@expo/vector-icons')return{Ionicons:'Ionicons'};if(id==='expo-linear-gradient')return{LinearGradient:'LinearGradient'};
  if(id==='pako')return pakoBoundary??{Inflate:class{constructor(){deny();}}};
  if(id==='expo-constants')return{__esModule:true,default:{expoConfig:{extra:{}}}};
  if(id==='expo-application')return{nativeApplicationVersion:'1.0.0',nativeBuildVersion:'1'};
  if(id==='react-native-maps')return{__esModule:true,default:'NativeGoogleMap',Polygon:'NativeGooglePolygon',Polyline:'NativeGooglePolyline',Marker:'NativeGoogleMarker',PROVIDER_GOOGLE:'google'};
  if(id==='react-native-svg')return{__esModule:true,default:'svg',SvgXml:'SvgXml',Image:'image',RadialGradient:'radialGradient',LinearGradient:'linearGradient',Stop:'stop',Path:'path',Polyline:'polyline',Circle:'circle',Line:'line',Rect:'rect',Ellipse:'ellipse',Defs:'defs',Pattern:'pattern',ClipPath:'clipPath',G:'g'};
  if(id==='@react-native-async-storage/async-storage')return{__esModule:true,default:asyncStorage??{getItem:deny,setItem:deny,removeItem:deny}};
  if(id==='react-native-purchases')return{__esModule:true,default:new Proxy({},{get:()=>deny})};
  if(id==='expo-video')return{VideoView:'VideoView',VideoAirPlayButton:'VideoAirPlayButton',useVideoPlayer:(_src,configure)=>{const p={...player};configure?.(p);return p;}};
  if(id==='expo-audio')return{useAudioPlayer:()=>({...player}),useAudioPlayerStatus:()=>({currentTime:0,duration:0,isLoaded:false,isBuffering:false,playing:false}),setAudioModeAsync:deny};
  if(id==='expo-camera')return{CameraView:'CameraView',useCameraPermissions:()=>[null,deny]};
  if(id==='expo-image-picker')return{requestMediaLibraryPermissionsAsync:deny,launchImageLibraryAsync:deny};
  if(id==='expo-asset')return{Asset:{loadAsync:deny}};if(id==='expo-sensors')return{Pedometer:{getStepCountAsync:deny,watchStepCount:deny}};if(id==='expo-location')return{};if(id==='@appeeky/expo-healthkit')return{isAvailable:()=>false};
  if(!id.startsWith('.'))throw Error('Unapproved external preview dependency: '+id+' in '+file);
  const target=path.posix.normalize(path.posix.join(path.posix.dirname(file),id)),base=path.posix.basename(target);
  if(base in actualBoundary)return actualBoundary[base];
  if(/\.(jpg|jpeg|png|webp|mp3|mp4|mov)$/i.test(target))return{__file:path.join(root,target)};
  if(target.endsWith('.json'))return JSON.parse(readSource(target));
  for(const ext of ['.ts','.tsx','.js','.cjs','']){const name=target+ext;if(fs.existsSync(path.join(root,name))&&fs.statSync(path.join(root,name)).isFile())return load(name);}
  throw Error('Missing source preview module '+id+' in '+file);
 };
 new Function('require','module','exports','__DEV__','process','fetch','setTimeout','setInterval',source)(req,module,module.exports,false,{env},fetcher??deny,timers?.setTimeout??deny,timers?.setInterval??deny);return module.exports;}
 function expand(n,key='root'){if(Array.isArray(n))return n.map((c,i)=>expand(c,key+'.'+i));if(!n||typeof n!=='object')return n;
  if(n.type==='Fragment')return expand(n.props?.children,key+'.fragment');
  if(typeof n.type==='function'){const id=key+':'+n.type.name,h=instances.get(id)??{values:[],setters:[],memos:[],effects:[],name:n.type.name};instances.set(id,h);h.i=0;h.e=0;h.m=0;current=h;const tree=n.type(n.props);current=null;return expand(tree,id);}
  if(n.type==='FlatList')n={...n,props:{...n.props,children:[n.props.ListHeaderComponent,...(n.props.data??[]).map((item,index)=>n.props.renderItem?.({item,index})),!(n.props.data?.length)?n.props.ListEmptyComponent:null]}};
  return{type:n.type,props:{...n.props,children:[n.props?.children].flat(Infinity).map((c,i)=>expand(c,key+'.'+i))}};
 }
 return{load,expand,flushEffects,render:(name,props={})=>expand({type:load(name).default,props})};
}
