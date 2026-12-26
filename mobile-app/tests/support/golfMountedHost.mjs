// Executes real App/HostScreen handlers with synthetic hooks/native/auth. No device/server session.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import ts from 'typescript';
import {createRequire} from 'node:module';
const nodeRequire=createRequire(import.meta.url);
const root=fileURLToPath(new URL('../../',import.meta.url));
export function mountedGolfHarness({development=true,enabled=true,restoredScreens=false,watchTransport=false,watchSend,deliverySetup=false,productionGolf=false,phoneStorage,owner='11111111-1111-4111-8111-111111111111',user={id:'11111111-1111-4111-8111-111111111111'},projectUrl='https://rhkaerduobytsmezllpe.supabase.co',projectRef='rhkaerduobytsmezllpe',readSource=file=>fs.readFileSync(path.join(root,file),'utf8')}={}){
 let current=user,rendering,reader=null,activeState='active';const cache=new Map(),listeners=new Set(),stateListeners=new Set(),memberBags=new Map();const calls={verified:0,nativeGPS:0,alerts:[],watch:[],watchDerived:[],bag:[]};
 const session=()=>current?{user:current,access_token:'synthetic-access-token'}:null;
 const client = { auth: {
  getSession: async () => ({ data: { session: session() } }),
  getUser: async () => { calls.verified++; return reader ? reader() : { data: { user: current } }; },
  onAuthStateChange(callback) { listeners.add(callback); return { data: { subscription: { unsubscribe() { listeners.delete(callback); } } } }; },
 },
 rpc(name,args){
  if(name==='soulanova_get_my_all_access'){
   const memberId=current?.id;
   const data=memberId?{schemaVersion:1,memberId,entitlementKey:'soulanova_all_access',active:!current.is_anonymous,accessUntil:null}:null;
   const result=Promise.resolve({data,error:null});
   return Object.assign(result,{abortSignal:()=>result});
  }
  return (async()=>{calls.bag.push({name,args,memberId:current?.id??null});if(!current?.id)return{data:null,error:{code:'42501'}};let bag=memberBags.get(current.id)??{schemaVersion:1,memberId:current.id,revision:0,clubs:[]};if(name==='soulgolf_save_bag'){if(args?.p_expected_revision!==bag.revision)return{data:null,error:{code:'40001'}};bag={schemaVersion:1,memberId:current.id,revision:bag.revision+1,clubs:args.p_clubs};memberBags.set(current.id,bag);}else if(name!=='soulgolf_get_bag')return{data:null,error:{code:'42883'}};return{data:structuredClone(bag),error:null};})();
 }
 };

 function hook(initial){const h=rendering,i=h.index++;if(!(i in h.cells))h.cells[i]=typeof initial==='function'?initial():initial;return[h.cells[i],value=>{h.cells[i]=typeof value==='function'?value(h.cells[i]):value;h.dirty=true;}];}
 const react={createContext:value=>({defaultValue:value,Provider:'ContextProvider'}),useContext:context=>context.defaultValue,createElement:(type,props,...children)=>({type,props:{...props,children:children.length===1?children[0]:children}}),useState:hook,useRef(value){return hook(()=>({current:value}))[0];},useMemo(fn,deps){const h=rendering,i=h.index++,old=h.cells[i];if(!old||!same(old.deps,deps))h.cells[i]={deps,value:fn()};return h.cells[i].value;},useCallback(fn,deps){const h=rendering,i=h.index++,old=h.cells[i];if(!old||!same(old.deps,deps))h.cells[i]={deps,fn};return h.cells[i].fn;},useEffect(fn,deps){const h=rendering,i=h.index++,old=h.cells[i];if(!old||!same(old.deps,deps)){h.cells[i]={deps,cleanup:old?.cleanup};h.pending.push(()=>{h.cells[i].cleanup?.();h.cells[i].cleanup=fn();});}},useSyncExternalStore(subscribe,snapshot){const h=rendering;react.useEffect(()=>subscribe(()=>{h.dirty=true;}),[subscribe]);return snapshot();}};
 function same(a,b){return a&&b&&a.length===b.length&&a.every((v,i)=>v===b[i]);}
 const native={PanResponder:{create:()=>({panHandlers:{}})},NativeModules:watchTransport?{SoulWalkWatchConnectivityModule:{async status(){return{activated:true,paired:true,appInstalled:true,reachable:true};},async sendGolfDemo(payload){calls.watch.push(payload);return watchSend?watchSend(payload):{accepted:true};}},SoulGolfTransientModule:{async deviceCacheSendWatch(config){calls.watchDerived.push(config);return watchSend?watchSend(config):{accepted:true,status:'verified-and-persisted'};}}}:{},Platform:{OS:'ios'},useWindowDimensions:()=>({width:390,height:844}),StyleSheet:{create:x=>x},AppState:{get currentState(){return activeState;},addEventListener(_event,fn){stateListeners.add(fn);return{remove(){stateListeners.delete(fn);}};}},Alert:{alert(...args){calls.alerts.push(args);}}};
 if(phoneStorage)native.NativeModules.SoulWalkWatchConnectivityModule={...native.NativeModules.SoulWalkWatchConnectivityModule,...phoneStorage};
 for(const name of ['View','Text','ScrollView','TouchableOpacity','ImageBackground','Image','StatusBar','SafeAreaView','Pressable','TextInput'])native[name]=name;
 const actual=['MemberProgramAccessPrompt.tsx','memberProgramAccess.ts','soulgolf/touchTarget/memberBag.ts','soulgolf/touchTarget/memberBagCloud.ts','soulgolf/touchTarget/persistentMemberBag.ts','soulgolf/canonical/src/components/Bag.tsx','soulgolf/fairwaymapper/directory.ts','soulgolf/canonical/src/data/courseDirectory.ts','soulgolf/premiumMap/ExistingDemoMap.tsx','soulgolf/premiumMap/demoPresentation.ts','soulgolf/premiumMap/geometry.ts','soulgolf/premiumMap/presentation.ts','soulgolf/premiumMap/SoulGolfCourseMap.tsx','soulgolf/memberCourses/discovery.ts','soulgolf/memberCourses/memberDiscoveryProvider.ts','soulgolf/completeCourse/memberCourseDiscovery.ts','soulgolf/memberCourses/flow.ts','soulgolf/memberCourses/nativeGateway.ts','soulgolf/memberCourses/MemberCoursesScreen.tsx','soulgolf/outlinesV1/nativeClient.ts','soulgolf/outlinesV1/adapter.ts','soulgolf/outlinesV1/session.ts','soulgolf/outlinesV1/courseSession.ts','soulgolf/outlinesV1/courseEnvelope.ts','soulgolf/outlinesV1/decode.ts','soulgolf/outlinesV1/envelope.ts','soulgolf/outlinesV1/OutlinePreview.tsx','soulgolf/restored/Dashboard.tsx','soulgolf/premiumRoundSummary.ts','soulgolf/SoulGolfRoundOverview.tsx','soulgolf/SoulGolfBottomNavigation.tsx','soulgolf/canonical/src/components/Premium.tsx','soulgolf/canonical/src/components/GolfGraphics.tsx','soulgolf/canonical/src/theme/tokens.ts','soulgolf/developmentAccess.ts','soulgolf/SoulGolfPlayScreen.tsx','soulgolf/canonical/src/data/teeTimes/courseAccess.ts','soulgolf/canonical/src/data/teeTimes/discovery.ts','soulgolf/canonical/src/data/teeTimes/bookingLinks.ts','soulgolf/canonical/src/domain/teeTimes/types.ts','soulgolf/canonical/src/data/courseIdentity.ts','soulgolf/canonical/src/data/openGolf.ts','soulgolf/canonical/src/data/zip.ts','soulgolf/canonical/src/data/courseFacts.ts','soulgolf/canonical/src/domain/golf.ts','soulgolf/canonical/src/domain/bag.ts','soulgolf/realCourseOutline.ts','soulgolf/geometryCoverage.ts','soulgolf/GeometryCoverageSummary.tsx','soulgolf/DeliveredCourseView.tsx','soulgolf/receiveOperation.ts','soulgolf/OwnerCourseDelivery.tsx','soulgolf/watchReceipt.ts','soulgolf/deliveredCourseState.ts','soulgolf/DeliveredCourseExplorer.tsx','soulgolf/watchFeedback.ts','soulgolf/permittedWatchRound.ts','soulgolf/watchRoundDeliveryRetry.ts','soulgolf/watchRoundIntent.ts','watchWorkoutBridge.ts','design/YogaStudioHero.tsx','design/tokens.ts','design/styles.ts','design/ProgramHero.tsx','YogaDiscoveryScreen.tsx','yogaMobileCatalog.ts','soulgolf/SoulGolfPhotographicHeader.tsx','soulgolf/SoulGolfCourseSelection.tsx','soulgolf/SoulGolfClubhouse.tsx','soulgolf/osmWatchSnapshot.ts','soulgolf/watchDemo.ts','soulgolf/roundWatch.ts','soulgolf/watchDemoNative.ts','soulgolf/watchSnapshot.ts','App.tsx','soulgolf/SoulGolfHostScreen.tsx','soulgolf/SoulGolfBetaNavigator.tsx','soulgolf/SoulGolfBetaEntry.tsx','soulgolf/ownerPreview.ts','soulgolf/hostCheckpoint.ts','soulgolf/integration.ts','soulgolf/navigation.ts','soulgolf/permissions.ts','soulgolf/programOrder.ts','programLineup.ts','yogaNavigation.ts','chairYogaOwnerGate.ts'];
 actual.push('soulgolf/roundSync.ts','soulgolf/fieldRound.ts','soulgolf/phoneRoundStorage.ts','soulgolf/phoneRoundNativeStorage.ts','soulgolf/touchTarget/deviceMemberBag.ts');
 if(productionGolf)actual.push('soulgolf/internalTestFlightPolicy.ts');
 function marker(name){return Object.defineProperty(()=>null,'name',{value:name});}
 function load(file){if(cache.has(file))return cache.get(file).exports;const module={exports:{}};cache.set(file,module);const source=ts.transpileModule(readSource(file),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React,esModuleInterop:true}}).outputText;
 const require=request=>{
  if(request.endsWith('.json'))return JSON.parse(fs.readFileSync(path.resolve(root,path.dirname(file),request),'utf8'));
  if(request==='./assets/yoga/yoga-mobile-catalog-contract-v1.json')return JSON.parse(fs.readFileSync(path.join(root,'assets/yoga/yoga-mobile-catalog-contract-v1.json'),'utf8'));
  if(request==='pako')return nodeRequire('pako');
  if(request==='react')return{__esModule:true,default:react,...react};
  if(request==='react-native')return native;
  if(request==='react-native-svg')return{__esModule:true,default:'svg',Image:'image',LinearGradient:'linearGradient',Stop:'stop',Defs:'defs',G:'g',Path:'path',Pattern:'pattern',Rect:'rect',Polyline:'polyline'};
  if(request==='expo-application')return{nativeApplicationVersion:'1.0.0',nativeBuildVersion:'1'};
  if(request==='expo-notifications')return{getLastNotificationResponseAsync:async()=>null,addNotificationResponseReceivedListener:()=>({remove(){}})};
  if(request==='expo-linear-gradient')return{LinearGradient:'LinearGradient'};
  if(request==='@expo/vector-icons')return{Ionicons:'Ionicons'};
  if(request.endsWith('PlatformBuildInfo'))return{PlatformBuildInfoButton:marker('PlatformBuildInfoButton'),ProgramBuildInfoLayer:({children})=>children};
  if(/\.(jpg|png|mp3|mp4)$/.test(request))return request;
  if(request.endsWith('supabase'))return{supabase:client,supabaseProjectUrl:projectUrl};
  if(request.endsWith('notificationReminders'))return{addReminderForegroundRefresh:()=>()=>{},setActiveReminderMember:async()=>{}};
  if(request.endsWith('watchWorkoutBridge'))return{readWatchConnection:async()=>watchTransport?{supported:true,activated:true,paired:true,appInstalled:true,reachable:true}:{supported:false,activated:false,paired:false,appInstalled:false,reachable:false},subscribeWatchWorkout:()=>()=>{},subscribeSoulGolfWatchRefresh:()=>()=>{}};
  if(request.endsWith('watchV3RequestDiagnostics'))return{recordWatchV3Diagnostic:()=>{},readWatchV3Diagnostics:async()=>[]};
  if(request.endsWith('watchRoundRecovery'))return{readReadyStonyFordRoundForWatch:async()=>null,firstUnplayedWatchHole:()=>1};
  if(request.endsWith('chairYogaAccess'))return{chairYogaPreviewAccess:{canOpen:false}};
  if(request.endsWith('nearbyNative'))return{createNativeNearbyLocation:()=>async()=>{throw Error('Native location disabled in synthetic host');}};
  if(request.endsWith('ownedLocation'))return{foregroundLocationOwnership:{acquireGolfForeground(){calls.nativeGPS++;return null;}}};
  if(!restoredScreens&&request.endsWith('SoulGolfCourseSelection'))return{SoulGolfCourseSelection:marker('SoulGolfCourseSelection')};
  if(!restoredScreens&&request.endsWith('SoulGolfClubhouse'))return{SoulGolfClubhouse:marker('SoulGolfClubhouse')};
  if(request.includes('canonical/src/components/ui'))return{editorialFont:'Georgia'};
  if(request.includes('canonical/src/components/Premium'))return{CountryClubHero:marker('CountryClubHero'),PhotoFeature:marker('PhotoFeature')};
  if(request.includes('canonical/src/theme/assets'))return{brandLogo:'approved-logo',premiumImages:{hero:'approved-hero',fairway:'approved-fairway',bag:'approved-bag',tee:'approved-tee'}};
  if(request.includes('canonical/src/components/OtterkillExplorer'))return{OtterkillExplorer:marker('OtterkillExplorer')};
  if(request.includes('canonical/src/data/otterkill/course'))return{offlineOtterkill:{id:'owner-export:otterkill:10916',tees:[],holes:Array.from({length:18},(_,i)=>({number:i+1})),demo:false}};
  if(request.includes('canonical/src/integration/courseExplorerSynthetic'))return{CourseGroupDemo:marker('CourseGroupDemo')};
  if(request.includes('canonical/src/components/Bag'))return{Bag:marker('Bag')};
  if(request.startsWith('.')){const target=path.posix.normalize(path.posix.join(path.posix.dirname(file),request.replace(/\.tsx?$/,'')));for(const ext of ['.ts','.tsx'])if(actual.includes(target+ext))return load(target+ext);return{__esModule:true,default:marker(path.posix.basename(target))};}
  throw Error('Unexpected synthetic dependency '+request);
 };
 new Function('require','module','exports','__DEV__','process',source)(require,module,module.exports,development,{env:{EXPO_PUBLIC_SOULGOLF_PROVIDER_DELIVERY_SETUP:deliverySetup?'true':'false',EXPO_PUBLIC_SOULGOLF_OWNER_PREVIEW:enabled?'true':'false',EXPO_PUBLIC_SOULGOLF_OWNER_USER_ID:owner,EXPO_PUBLIC_SOULGOLF_DEVELOPMENT_PROJECT_REF:projectRef,...(productionGolf?{EXPO_PUBLIC_SOULGOLF_PRODUCTION_ENABLED:'true',EXPO_PUBLIC_SUPABASE_URL:projectUrl}:{})}});return module.exports;}
 function renderer(component,props={}){const h={cells:[],index:0,pending:[],dirty:true,tree:null,render(){rendering=h;h.index=0;h.pending=[];h.dirty=false;h.tree=component(props);if(h.tree?.type?.name==='ProgramBuildInfoLayer')h.tree=h.tree.props.children;rendering=null;for(const fn of h.pending)fn();return h.tree;},async flush(){for(let i=0;i<24;i++){if(h.dirty)h.render();await Promise.resolve();}return h.tree;},dispose(){for(const cell of h.cells)cell?.cleanup?.();}};return h;}
 const app=renderer(load('App.tsx').default);
 return{app,calls,client,renderer,module:load,hostComponent:()=>{const Host=load('soulgolf/SoulGolfHostScreen.tsx').default;return props=>Host({memberId:current?.id??null,currentMemberId:()=>current?.id??null,onBack:()=>{},...props});},bag(memberId=current?.id){return memberBags.get(memberId)??{schemaVersion:1,memberId,revision:0,clubs:[]};},auth(user){current=user;for(const fn of [...listeners])fn(user?'SIGNED_IN':'SIGNED_OUT',session());},deferVerification(fn){reader=fn;},visibility(state){activeState=state;for(const fn of [...stateListeners])fn(state);}};
}
export function nodes(node){if(!node||typeof node!=='object')return[];return[node,...[node.props?.children].flat(Infinity).flatMap(nodes)];}
export function cards(tree){return nodes(tree).filter(n=>n.type?.name==='ProgramCard');}
export function clickCard(card){const tree=card.type(card.props);const button=nodes(tree).find(n=>n.type==='TouchableOpacity');if(!button.props.disabled)button.props.onPress();return button;}
