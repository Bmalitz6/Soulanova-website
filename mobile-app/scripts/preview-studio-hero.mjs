// Local source-rendered review only. No Metro, member, provider or device calls.
import fs from 'node:fs';import path from 'node:path';import os from 'node:os';import {Buffer} from 'node:buffer';import {fileURLToPath,pathToFileURL} from 'node:url';import {spawn,execFileSync} from 'node:child_process';import {createRequire} from 'node:module';
import {golfVisualSource} from '../tests/support/golfVisualSource.mjs';
import {mountedGolfHarness,cards,nodes} from '../tests/support/golfMountedHost.mjs';
import {programVisualSource} from '../tests/support/programVisualSource.mjs';
import {HomeHero} from '../tests/support/homeHeroPreview.mjs';
const require=createRequire(import.meta.url),WebSocket=require('ws'),appRoot=fileURLToPath(new URL('../',import.meta.url));
const out=path.resolve(appRoot,'../docs/mobile-visuals-stracka-readiness-2026-11-14');fs.mkdirSync(out,{recursive:true});
const prior=fs.readFileSync(path.resolve(appRoot,'../docs/mobile-home-tagline-preview-2026-11-14/home-hero-preview.html'),'utf8');const photo=prior.match(/data:image\/jpeg;base64,([A-Za-z0-9+/=]+)/)[1];
const fr=path.join(appRoot,'node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons'),icons=JSON.parse(fs.readFileSync(path.join(fr,'glyphmaps/Ionicons.json'),'utf8')),fontURL=path.relative(out,path.join(fr,'Fonts/Ionicons.ttf')).split(path.sep).join('/');let safeTop=59;fs.writeFileSync(path.join(out,'wellness-photo-existing.jpg'),Buffer.from(photo,'base64'));
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function css(style){const a=typeof style==='function'?style({pressed:false}):Array.isArray(style)?Object.assign({},...style.flat(Infinity).filter(Boolean)):style??{};return Object.entries(a).map(([k,v])=>{if(v===undefined||v===null)return'';for(const [axis,one,two]of [['Horizontal','Left','Right'],['Vertical','Top','Bottom']])if(k.endsWith(axis)){const pre=k.slice(0,-axis.length);return`${pre}-${one.toLowerCase()}:${v}px;${pre}-${two.toLowerCase()}:${v}px`;}if(k==='flex')return`flex:${v} 1 0%`;if(k==='textShadowColor'||k==='textShadowRadius')return'';return k.replace(/[A-Z]/g,c=>'-'+c.toLowerCase())+':'+v+(typeof v==='number'&&!['fontWeight','opacity','zIndex','flexGrow','flexShrink'].includes(k)?'px':'');}).join(';');}
function uri(source){
 const link=file=>path.relative(out,file).split(path.sep).join('/');
 if(source==='approved-hero')return link(path.join(appRoot,'soulgolf/canonical/assets/premium/hero.webp'));
 if(source==='approved-logo')return link(path.join(appRoot,'soulgolf/canonical/assets/brand/soulanova-logo.png'));
 if(typeof source==='string'&&source.includes('assets/programs/yoga.jpg'))return link(path.join(appRoot,'assets/programs/yoga.jpg'));
 if(source?.__file)return link(source.__file);
 if(source?.uri?.includes('photo-1470252649378'))return'wellness-photo-existing.jpg';
 return'';
}
function render(n,inText=false){if(n===null||n===undefined||typeof n==='boolean')return'';if(Array.isArray(n))return n.map(x=>render(x,inText)).join('');if(typeof n==='string'||typeof n==='number')return esc(n);const p=n.props??{};let tag='div',s='display:flex;flex-direction:column;flex-shrink:0;min-height:0;position:relative;',attrs='';if(n.type==='Ionicons')return`<span style="font-family:Ionicons;font-size:${p.size}px;color:${p.color}">${String.fromCodePoint(icons[p.name])}</span>`;if(n.type==='Text'){tag=inText?'span':'div';s='white-space:pre-wrap;overflow-wrap:anywhere;';attrs+=' data-native-text="true"';}if(['svg','path','circle','line','rect','ellipse','defs','clipPath','g'].includes(n.type)){tag=n.type;s='';attrs=Object.entries(p).filter(([k])=>!['children','style','pointerEvents','testID','accessibilityLabel'].includes(k)).map(([k,v])=>' '+(k==='viewBox'||k==='preserveAspectRatio'?k:k.replace(/[A-Z]/g,c=>'-'+c.toLowerCase()))+'="'+esc(v)+'"').join('');}
 if(n.type==='Switch')return`<div role="switch" style="width:44px;height:26px;border-radius:14px;background:${p.value?'#086B63':'#D2DBD5'};flex-shrink:0;position:relative"><span style="position:absolute;top:3px;${p.value?'right':'left'}:3px;width:20px;height:20px;border-radius:50%;background:white"></span></div>`;if(n.type==='TextInput'){tag='input';s='display:block;min-width:0;';attrs+=` value="${esc(p.secureTextEntry?'':p.value??'')}" placeholder="${esc(p.placeholder??'')}"`; }
 if(n.type==='Image'){tag='img';s='display:block;flex-shrink:0;object-fit:contain;';attrs=` src="${uri(p.source)}"`;}
 if(n.type==='ImageBackground')s+=`background-image:url(${uri(p.source)});background-size:cover;background-position:center;`;
 if(n.type==='LinearGradient')s+=`background-image:linear-gradient(to bottom,${p.colors.map((c,i)=>c+' '+(p.locations?.[i]??i/(p.colors.length-1))*100+'%').join(',')});`;
 s+=css(p.style);if(p.testID)attrs+=' data-testid="'+esc(p.testID)+'"';if(p.accessibilityLabel)attrs+=' aria-label="'+esc(p.accessibilityLabel)+'"';

 if(n.type==='ScrollView'&&p.horizontal){return`<div${attrs} style="${s};flex-direction:row;overflow-x:auto;overflow-y:hidden"><div style="display:flex;flex-direction:row;${css(p.contentContainerStyle)}">${render(p.children)}</div></div>`;}
 if(n.type==='ScrollView'){attrs+=' data-scroll="true"';return`<div${attrs} style="${s};overflow-y:auto;overflow-x:hidden"><div style="display:flex;flex-direction:column;flex-shrink:0;${css(p.contentContainerStyle)}">${render(p.children)}</div></div>`;}
 return`<${tag}${attrs} style="${s}">${['Image','TextInput'].includes(n.type)?'':render(p.children,n.type==='Text'||inText)}</${tag}>`;
}

function html(tree,height){return`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta charset="utf-8"><style>@font-face{font-family:Ionicons;src:url(${fontURL})}*{box-sizing:border-box;border-style:solid;border-width:0}::-webkit-scrollbar{width:0;height:0}body{margin:0;font:14px -apple-system,BlinkMacSystemFont,sans-serif;background:#F7F8F5}main{height:${height}px;display:flex;flex-direction:column;padding-top:${height===220||!nodes(tree).some(n=>n.type==='SafeAreaView')?0:safeTop}px}img{max-width:100%}[data-testid="yoga-studio-source"]{max-width:none}</style></head><body><main>${render(tree)}</main></body></html>`;}
function heroFixture(n){if(Array.isArray(n))return n.map(heroFixture);if(!n||typeof n!=='object')return n;if(n.type?.name==='HomeHero')return{type:HomeHero,props:{userId:null,onOpenDashboard(){}}};return{...n,props:{...n.props,children:heroFixture(n.props?.children)}};}
const cases=[];
for(const phase of ['before','after'])for(const [width,height] of [[320,568],[390,844],[440,956]]){
 safeTop=width===320?20:59;
 const readSource=phase==='before'?file=>execFileSync('git',['show','2f1b1cf:mobile-app/'+file],{cwd:appRoot,encoding:'utf8',maxBuffer:10e6}):file=>fs.readFileSync(path.join(appRoot,file),'utf8');
 const v=golfVisualSource(width,height,readSource),h=mountedGolfHarness({restoredScreens:true,readSource});await h.app.flush();
 const home=v.expand(heroFixture(h.app.tree));const card=v.expand(cards(h.app.tree)[0]);
 const programs=programVisualSource(width,height,readSource,{initialStates:{NotificationsSettingsScreen:{2:true}}});
 const baseProps={onBack(){},onOpenAccount(){},onOpenProgram(){},onOpenNotifications(){},userId:null,memberId:null,email:null,emailSignedIn:'Preview member'};
 const screenCases=[['home',home],['golf-card',card],['explorer',v.explorer()]];
 for(const [name,file,props]of [
  ['yoga','YogaDiscoveryScreen.tsx',{}],['strength','SoulStrengthScreen.tsx',{}],['stretch','SoulStretchScreen.tsx',{}],
  ['tai-chi','TaiChiScreen.tsx',{}],['meditation','MeditationScreen.tsx',{}],['soulwalk','SoulWalkScreen.tsx',{}],
  ['freestyle','FreeWalkScreen.tsx',{}],['fuel','SoulFuelScreen.tsx',{}],['dashboard','DashboardScreen.tsx',{}],
  ['account','MemberScreen.tsx',{}],['sign-in','MemberScreen.tsx',{emailSignedIn:null}],
  ['safety','SoulSafe.tsx',{}],['notifications','NotificationsSettingsScreen.tsx',{memberId:'11111111-1111-4111-8111-111111111111'}],
 ])screenCases.push([name,programs.render(file,{...baseProps,...props})]);
 const sourceText=n=>typeof n==='string'?n:Array.isArray(n)?n.map(sourceText).join(''):n&&typeof n==='object'?sourceText(n.props?.children):'';
 const progress=screenCases.find(([name])=>name==='dashboard')[1];nodes(progress).find(n=>n.props?.accessibilityLabel?.startsWith('Program progress.')).props.onPress();screenCases.push(['progress',programs.render('DashboardScreen.tsx',baseProps)]);
 const walk=screenCases.find(([name])=>name==='soulwalk')[1];nodes(walk).find(n=>n.type==='TouchableOpacity'&&sourceText(n).includes('Guided SoulWalk')).props.onPress();screenCases.push(['guided-walk',programs.render('SoulWalkScreen.tsx',baseProps)]);
 const preferences=programs.load('dashboardPreferences.ts').defaultDashboardPreferences();
 screenCases.push(['settings',programs.render('DashboardSettings.tsx',{preferences,goals:{},onClose(){},onSave(){throw Error('Preview write forbidden');}})]);
 const yoga=screenCases.find(([name])=>name==='yoga')[1];
 const first=nodes(yoga).find(n=>n.props?.accessibilityLabel?.includes('Show movement order'));
 first.props.onPress();screenCases.push(['yoga-expanded',programs.render('YogaDiscoveryScreen.tsx',{onBack(){}})]);
 const {renderSoulGolfNavigation}=programs.load('soulgolf/SoulGolfBetaNavigator.tsx');
 const Photo=programs.load('soulgolf/SoulGolfPhotographicHeader.tsx').SoulGolfPhotographicHeader;
 const Bag=programs.load('soulgolf/canonical/src/components/Bag.tsx').Bag;
 const golf=renderSoulGolfNavigation({view:'bag',memberReady:true,busy:false,selected:null,message:''},{open:async()=>true,back(){},selectCourse:async()=>false,enableGPS:async()=>false},{Header:()=>({type:Photo,props:{}}),CourseExplorer:()=>null,MyGolfBag:()=>({type:Bag,props:{clubs:[],unit:'yd',sessionOnly:true,onSave(){throw Error('Preview write forbidden');}}}),GPS:()=>null},true,()=>{},true);
 screenCases.push(['golf-bag',programs.expand({type:'SafeAreaView',props:{style:{flex:1},children:golf}})]);
 for(const [name,tree]of screenCases.filter(([name])=>['yoga','yoga-expanded','home','golf-card','explorer'].includes(name))){
  const file=`${phase}-${name}-${width}.html`;fs.writeFileSync(path.join(out,file),html(tree,name==='golf-card'?220:height));cases.push({phase,name,width,height:name==='golf-card'?220:height,file});
 }
 if(width===390){for(const name of ['yoga']){const file=`${phase}-${name}-large-type.html`;const tree=screenCases.find(([n])=>n===name)[1];fs.writeFileSync(path.join(out,file),html(tree,height));cases.push({phase,name:name+'-large-type',width,height,file,largeType:true});}}
 h.app.dispose();
}

const profile=fs.mkdtempSync(path.join(os.tmpdir(),'soulanova-ux-review-')),chrome=spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore'});let ws;
try{const active=path.join(profile,'DevToolsActivePort');for(let i=0;i<100&&!fs.existsSync(active);i++)await new Promise(r=>setTimeout(r,100));const [port]=fs.readFileSync(active,'utf8').split('\n');const target=await(await fetch(`http://127.0.0.1:${port}/json/new?about:blank`,{method:'PUT'})).json();ws=new WebSocket(target.webSocketDebuggerUrl);await new Promise((res,rej)=>{ws.once('open',res);ws.once('error',rej);});let id=0;const q=new Map();ws.on('message',raw=>{const m=JSON.parse(raw);if(m.id&&q.has(m.id)){const p=q.get(m.id);q.delete(m.id);if(m.error)p.reject(Error(m.error.message));else p.resolve(m.result);}});const call=(method,params={})=>new Promise((resolve,reject)=>{const n=++id;q.set(n,{resolve,reject});ws.send(JSON.stringify({id:n,method,params}));});await call('Page.enable');
 const results=[];
 for(const c of cases){await call('Emulation.setDeviceMetricsOverride',{width:c.width,height:c.height,deviceScaleFactor:1,mobile:true});await call('Page.navigate',{url:pathToFileURL(path.join(out,c.file)).href});await new Promise(r=>setTimeout(r,100));await call('Runtime.evaluate',{expression:'document.fonts.ready',awaitPromise:true});
  if(c.largeType)await call('Runtime.evaluate',{expression:`document.querySelectorAll('[data-native-text],input').forEach(el=>{const s=getComputedStyle(el);el.style.fontSize=parseFloat(s.fontSize)*1.35+'px';if(s.lineHeight!=='normal')el.style.lineHeight=parseFloat(s.lineHeight)*1.35+'px';})`});
  if(c.name==='progress')await call('Runtime.evaluate',{expression:`document.querySelector('[aria-label^="Program progress."]')?.scrollIntoView({block:'start'})`});
  const measure=await call('Runtime.evaluate',{expression:`(()=>{const map=document.querySelector('[data-testid="map-viewport"]');const wordmark=document.querySelector('[data-testid="soulanova-wordmark"]');return{overflow:document.documentElement.scrollWidth>innerWidth,mapHeight:map?.getBoundingClientRect().height,mapTop:map?.getBoundingClientRect().top,wordmarkWidth:wordmark?.getBoundingClientRect().width,wordmarkClipped:wordmark?wordmark.scrollWidth>wordmark.clientWidth:false}})()`,returnByValue:true});
  const shot=await call('Page.captureScreenshot',{format:'png'});const png=c.file.replace('.html','.png');fs.writeFileSync(path.join(out,png),Buffer.from(shot.data,'base64'));results.push({...c,...measure.result.value,png});
 }
 fs.writeFileSync(path.join(out,'validation.json'),JSON.stringify({kind:'React Native JSX rendered through local HTML/CSS adapter; not physical-device screenshots',baseline:'2f1b1cf',health:'Unavailable fixtures; no invented readings',results},null,2)+'\n');console.log(JSON.stringify(results.map(({phase,name,width,overflow,mapHeight,mapTop,wordmarkClipped})=>({phase,name,width,overflow,mapHeight,mapTop,wordmarkClipped})),null,2));
}finally{ws?.close();chrome.kill('SIGTERM');}
