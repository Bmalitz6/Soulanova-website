// Local source-rendered review only. No Metro, member, provider or device calls.
import fs from 'node:fs';import path from 'node:path';import os from 'node:os';import {Buffer} from 'node:buffer';import {fileURLToPath,pathToFileURL} from 'node:url';import {spawn} from 'node:child_process';import {createRequire} from 'node:module';
import {nodes} from '../tests/support/golfMountedHost.mjs';
import {programVisualSource} from '../tests/support/programVisualSource.mjs';
const require=createRequire(import.meta.url),WebSocket=require('ws'),appRoot=fileURLToPath(new URL('../',import.meta.url));
const out='/private/tmp/session3-inapp-map-check';fs.mkdirSync(out,{recursive:true});
const fr=path.join(appRoot,'node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons'),icons=JSON.parse(fs.readFileSync(path.join(fr,'glyphmaps/Ionicons.json'),'utf8')),fontURL=path.relative(out,path.join(fr,'Fonts/Ionicons.ttf')).split(path.sep).join('/');let safeTop=59;
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function css(style){const evaluated=typeof style==='function'?style({pressed:false}):style;const a=Array.isArray(evaluated)?Object.assign({},...evaluated.flat(Infinity).filter(Boolean)):evaluated??{};return Object.entries(a).map(([k,v])=>{if(v===undefined||v===null)return'';for(const [axis,one,two]of [['Horizontal','Left','Right'],['Vertical','Top','Bottom']])if(k.endsWith(axis)){const pre=k.slice(0,-axis.length);return`${pre}-${one.toLowerCase()}:${v}px;${pre}-${two.toLowerCase()}:${v}px`;}if(k==='transform')return 'transform:'+v.map(t=>Object.entries(t).map(([a,b])=>a+'('+b+(a.startsWith('translate')?'px':'')+')').join(' ')).join(' ');if(k==='flex')return`flex:${v} 1 0%`;if(k==='textShadowColor'||k==='textShadowRadius')return'';return k.replace(/[A-Z]/g,c=>'-'+c.toLowerCase())+':'+v+(typeof v==='number'&&!['fontWeight','opacity','zIndex','flexGrow','flexShrink'].includes(k)?'px':'');}).join(';');}
function uri(source){
 const link=file=>path.relative(out,file).split(path.sep).join('/');
 if(source==='approved-hero')return link(path.join(appRoot,'soulgolf/canonical/assets/premium/hero.webp'));
 if(source==='approved-logo')return link(path.join(appRoot,'soulgolf/canonical/assets/brand/soulanova-logo.png'));
 if(typeof source==='string'&&source.includes('assets/programs/yoga.jpg'))return link(path.join(appRoot,'assets/programs/yoga.jpg'));
 if(source?.__file)return link(source.__file);
 if(source?.uri?.includes('photo-1470252649378'))return'wellness-photo-existing.jpg';
 return'';
}
function render(n,inText=false){if(n===null||n===undefined||typeof n==='boolean')return'';if(Array.isArray(n))return n.map(x=>render(x,inText)).join('');if(typeof n==='string'||typeof n==='number')return esc(n);const p=n.props??{};let tag='div',s='display:flex;flex-direction:column;flex-shrink:0;min-height:0;position:relative;',attrs='';if(n.type==='Ionicons')return`<span style="font-family:Ionicons;font-size:${p.size}px;color:${p.color}">${String.fromCodePoint(icons[p.name])}</span>`;if(n.type==='Text'){tag=inText?'span':'div';s='white-space:pre-wrap;overflow-wrap:anywhere;';attrs+=' data-native-text="true"';}if(['svg','path','circle','line','rect','ellipse','defs','clipPath','g','pattern','image','linearGradient','stop'].includes(n.type)){tag=n.type;s='';attrs=Object.entries(p).filter(([k])=>!['children','style','pointerEvents','testID','accessibilityLabel'].includes(k)).map(([k,v])=>' '+(['viewBox','preserveAspectRatio','patternUnits','patternTransform'].includes(k)?k:k.replace(/[A-Z]/g,c=>'-'+c.toLowerCase()))+'="'+esc(k==='href'&&v?.__file?'data:image/png;base64,'+fs.readFileSync(v.__file).toString('base64'):v)+'"').join('');}
 if(n.type==='Switch')return`<div role="switch" style="width:44px;height:26px;border-radius:14px;background:${p.value?'#086B63':'#D2DBD5'};flex-shrink:0;position:relative"><span style="position:absolute;top:3px;${p.value?'right':'left'}:3px;width:20px;height:20px;border-radius:50%;background:white"></span></div>`;if(n.type==='TextInput'){tag='input';s='display:block;min-width:0;';attrs+=` value="${esc(p.secureTextEntry?'':p.value??'')}" placeholder="${esc(p.placeholder??'')}"`; }
 if(n.type==='Image'){tag='img';s='display:block;flex-shrink:0;object-fit:'+ (p.resizeMode==='cover'?'cover':'contain') +';';attrs=` src="${uri(p.source)}"`;}
 if(n.type==='ImageBackground')s+=`background-image:url(${uri(p.source)});background-size:cover;background-position:center;`;
 if(n.type==='LinearGradient')s+=`background-image:linear-gradient(to bottom,${p.colors.map((c,i)=>c+' '+(p.locations?.[i]??i/(p.colors.length-1))*100+'%').join(',')});`;
 s+=css(p.style);if(n.type==='Image'&&p.style?.position==='absolute')s+=';width:100%;height:100%;';if(p.testID)attrs+=' data-testid="'+esc(p.testID)+'"';if(p.accessibilityRole)attrs+=' role="'+esc(p.accessibilityRole)+'"';if(p.accessibilityState?.selected!==undefined)attrs+=' aria-selected="'+p.accessibilityState.selected+'"';if(p.accessibilityLabel)attrs+=' aria-label="'+esc(p.accessibilityLabel)+'"';

 if(n.type==='ScrollView'&&p.horizontal){return`<div${attrs} data-scroll-x="${p.contentOffset?.x??0}" style="${s};flex-direction:row;overflow-x:auto;overflow-y:hidden"><div style="display:flex;flex-direction:row;${css(p.contentContainerStyle)}">${render(p.children)}</div></div>`;}
 if(n.type==='ScrollView'){attrs+=' data-scroll="true"';return`<div${attrs} style="${s};overflow-y:auto;overflow-x:hidden"><div style="display:flex;flex-direction:column;flex-shrink:0;${css(p.contentContainerStyle)}">${render(p.children)}</div></div>`;}
 return`<${tag}${attrs} style="${s}">${['Image','TextInput'].includes(n.type)?'':render(p.children,n.type==='Text'||inText)}</${tag}>`;
}

function html(tree,height){return`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta charset="utf-8"><style>@font-face{font-family:Ionicons;src:url(${fontURL})}*{box-sizing:border-box;border-style:solid;border-width:0}::-webkit-scrollbar{width:0;height:0}body{margin:0;font:14px -apple-system,BlinkMacSystemFont,sans-serif;background:#F7F8F5}main{height:${height}px;display:flex;flex-direction:column;padding-top:${height===220||!nodes(tree).some(n=>n.type==='SafeAreaView')?0:safeTop}px}img{max-width:100%}</style></head><body><main>${render(tree)}</main></body></html>`;}

const cases=[];
for(const [width,height]of [[320,568],[390,844],[430,932]]){
 const source=programVisualSource(width,height);
 const fixtures=source.load('soulgolf/canonical/src/demo/courseGroupFixture.ts');
 const model=fixtures.demoCourseGroupSelection(fixtures.makeExplorerFixture(),101,10,100000,100000,true);
 const hole=model.record.course.holes[0];
 const props={hole,courseId:model.record.course.id,courseName:model.record.course.name,holeNumbers:model.record.course.holes.map(h=>h.number),teeName:'DEMO White',courseChoices:[],teeChoices:[],now:100000,expiresAt:700000,tools:null,onHole(){},onTee(){},onCourse(){},onBag(){}};
 const component=source.load('soulgolf/premiumMap/ExistingDemoMap.tsx').ExistingDemoMap;
 const tree=source.expand({type:component,props:props});
 const file='native-map-'+width+'.html';fs.writeFileSync(path.join(out,file),html(tree,height));cases.push({name:'native-map',width,height,file});
}
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'soulanova-ux-review-')),chrome=spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore'});let ws;
try{const active=path.join(profile,'DevToolsActivePort');for(let i=0;i<100&&!fs.existsSync(active);i++)await new Promise(r=>setTimeout(r,100));const [port]=fs.readFileSync(active,'utf8').split('\n');const target=await(await fetch(`http://127.0.0.1:${port}/json/new?about:blank`,{method:'PUT'})).json();ws=new WebSocket(target.webSocketDebuggerUrl);await new Promise((res,rej)=>{ws.once('open',res);ws.once('error',rej);});let id=0;const q=new Map();ws.on('message',raw=>{const m=JSON.parse(raw);if(m.id&&q.has(m.id)){const p=q.get(m.id);q.delete(m.id);if(m.error)p.reject(Error(m.error.message));else p.resolve(m.result);}});const call=(method,params={})=>new Promise((resolve,reject)=>{const n=++id;q.set(n,{resolve,reject});ws.send(JSON.stringify({id:n,method,params}));});await call('Page.enable');
 const results=[];
 for(const c of cases){await call('Emulation.setDeviceMetricsOverride',{width:c.width,height:c.height,deviceScaleFactor:1,mobile:true});await call('Page.navigate',{url:pathToFileURL(path.join(out,c.file)).href});await new Promise(r=>setTimeout(r,100));await call('Runtime.evaluate',{expression:'document.fonts.ready',awaitPromise:true});
  if(c.largeType)await call('Runtime.evaluate',{expression:`document.querySelectorAll('[data-native-text],input').forEach(el=>{const s=getComputedStyle(el);el.style.fontSize=parseFloat(s.fontSize)*1.35+'px';if(s.lineHeight!=='normal')el.style.lineHeight=parseFloat(s.lineHeight)*1.35+'px';})`});
  await call('Runtime.evaluate',{expression:`document.querySelectorAll('[data-scroll-x]').forEach(el=>el.scrollLeft=Number(el.dataset.scrollX))`});
  if(c.name==='progress')await call('Runtime.evaluate',{expression:`document.querySelector('[aria-label^="Program progress."]')?.scrollIntoView({block:'start'})`});
  const measure=await call('Runtime.evaluate',{expression:`(()=>{const map=document.querySelector('[data-testid="premium-map-viewport"]');const buttons=[...document.querySelectorAll('[role="button"]')];const selected=document.querySelector('[aria-selected="true"]');const rect=selected?.getBoundingClientRect();return{overflow:document.documentElement.scrollWidth>innerWidth,mapHeight:map?.getBoundingClientRect().height,mapTop:map?.getBoundingClientRect().top,touchTargetCount:buttons.length,undersizedTouchTargets:buttons.filter(el=>{const r=el.getBoundingClientRect();return r.width<43.9||r.height<43.9}).length,selectedHoleVisible:rect?rect.left>=0&&rect.right<=innerWidth:undefined}})()`,returnByValue:true});

  const shot=await call('Page.captureScreenshot',{format:'png'});const png=c.file.replace('.html','.png');fs.writeFileSync(path.join(out,png),Buffer.from(shot.data,'base64'));results.push({...c,...measure.result.value,png});
 }
 fs.writeFileSync(path.join(out,'validation.json'),JSON.stringify({kind:'React Native JSX rendered through local HTML/CSS adapter; not physical-device screenshots',baseline:'23282aa-rejected',data:'Original offline fixtures; no licensed source or network calls',results},null,2)+'\n');console.log(JSON.stringify(results.map(({phase,name,width,overflow,mapHeight,mapTop,undersizedTouchTargets,selectedHoleVisible})=>({phase,name,width,overflow,mapHeight,mapTop,undersizedTouchTargets,selectedHoleVisible})),null,2));
}finally{ws?.close();chrome.kill('SIGTERM');}
