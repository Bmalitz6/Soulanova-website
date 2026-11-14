// Source-rendered browser preview, not physical iPhone/HealthKit acceptance.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import process from 'node:process';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {spawn} from 'node:child_process';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import {HomeHero,expanded,photoURL,text} from '../tests/support/homeHeroPreview.mjs';
import {Buffer} from 'node:buffer';
const require=createRequire(import.meta.url),WebSocket=require('ws');
const appRoot=fileURLToPath(new URL('../',import.meta.url));process.chdir(appRoot);
const {mountedGolfHarness,nodes}=await import('../tests/support/golfMountedHost.mjs');
const out=path.resolve(appRoot,'../docs/mobile-home-tagline-preview-2026-11-14');fs.mkdirSync(out,{recursive:true});
const response=await fetch(photoURL);if(!response.ok)throw Error('Existing hero photo unavailable');
const photo=Buffer.from(await response.arrayBuffer()).toString('base64');
const h=mountedGolfHarness();await h.app.flush();const header=nodes(h.app.tree).find(n=>n.type==='View'&&n.props.style?.paddingTop===65);if(!header)throw Error('Existing app header not found');
const hero=expanded(HomeHero({userId:null,onOpenDashboard(){}}));h.app.dispose();
const fontRoot=path.join(appRoot,'node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons');
const icons=JSON.parse(fs.readFileSync(path.join(fontRoot,'glyphmaps/Ionicons.json'),'utf8'));
const font=fs.readFileSync(path.join(fontRoot,'Fonts/Ionicons.ttf')).toString('base64');
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function style(value){const a=Array.isArray(value)?Object.assign({},...value.flat(Infinity).filter(Boolean)):value??{};return Object.entries(a).map(([k,v])=>{if(k==='paddingHorizontal')return`padding-left:${v}px;padding-right:${v}px`;if(k==='paddingVertical')return`padding-top:${v}px;padding-bottom:${v}px`;if(k==='marginHorizontal')return`margin-left:${v}px;margin-right:${v}px`;if(k==='marginVertical')return`margin-top:${v}px;margin-bottom:${v}px`;if(v===undefined||v===null||k==='overflow')return k==='overflow'?`overflow:${v}`:'';if(k==='flex')return`flex:${v} 1 0%`;const name=k.replace(/[A-Z]/g,c=>'-'+c.toLowerCase());const unit=typeof v==='number'&&!['fontWeight','opacity','zIndex','flexGrow','flexShrink'].includes(k)?'px':'';return name+':'+v+unit;}).join(';');}
function render(n,inText=false){if(n===null||n===undefined||typeof n==='boolean')return'';if(Array.isArray(n))return n.map(x=>render(x,inText)).join('');if(typeof n==='string'||typeof n==='number')return esc(n);if(typeof n.type==='function')return render(expanded(n),inText);const p=n.props??{},children=p.children;let tag='div',css='',attrs='';
 if(n.type==='Ionicons')return`<span style="font-family:Ionicons;font-size:${p.size}px;color:${p.color}">${String.fromCodePoint(icons[p.name])}</span>`;
 if(n.type==='Text'){tag=inText?'span':'div';css='white-space:pre-wrap;';if(text(n)==="It's Good for Your Soul.")attrs=' data-tagline="true"';}
 else if(n.type==='svg'){tag='svg';attrs=` width="${p.width}" height="${p.height}" viewBox="${p.viewBox}"`;}
 else if(n.type==='circle'){tag='circle';attrs=Object.entries(p).filter(([k])=>!['children','accessibilityLabel','style'].includes(k)).map(([k,v])=>' '+k.replace(/[A-Z]/g,c=>'-'+c.toLowerCase())+'="'+esc(v)+'"').join('');}
 else{css='display:flex;flex-direction:column;flex-shrink:0;position:relative;';}
 if(n.type==='ImageBackground')css+=`background-image:url(data:image/jpeg;base64,${photo});background-size:cover;background-position:center;`;
 if(n.type==='LinearGradient')css+=`background-image:linear-gradient(to bottom,${p.colors.map((c,i)=>c+' '+p.locations[i]*100+'%').join(',')});`;
 css+=style(p.style);return`<${tag}${attrs} style="${css}">${render(children,n.type==='Text'||inText)}</${tag}>`;
}
const html=`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Home hero — source-rendered preview</title><style>@font-face{font-family:Ionicons;src:url(data:font/ttf;base64,${font})}*{box-sizing:border-box}body{margin:0;background:#F5F8F3;font-family:-apple-system,BlinkMacSystemFont,sans-serif}main{padding:20px 20px 32px}</style></head><body><main>${render(header)}${render(hero)}</main></body></html>`;
const htmlPath=path.join(out,'home-hero-preview.html');fs.writeFileSync(htmlPath,html);
const userData=fs.mkdtempSync(path.join(os.tmpdir(),'soulanova-tagline-chrome-'));
const chrome=spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+userData,'about:blank'],{stdio:'ignore'});
let ws;
try{
 const active=path.join(userData,'DevToolsActivePort');for(let i=0;i<100&&!fs.existsSync(active);i++)await new Promise(r=>setTimeout(r,100));
 const [port]=fs.readFileSync(active,'utf8').trim().split('\n');
 const target=await(await fetch(`http://127.0.0.1:${port}/json/new?about:blank`,{method:'PUT'})).json();
 ws=new WebSocket(target.webSocketDebuggerUrl);await new Promise((resolve,reject)=>{ws.once('open',resolve);ws.once('error',reject);});
 let id=0;const pending=new Map();ws.on('message',raw=>{const m=JSON.parse(raw);if(m.id&&pending.has(m.id)){const p=pending.get(m.id);pending.delete(m.id);if(m.error)p.reject(Error(m.error.message));else p.resolve(m.result);}});
 const call=(method,params={})=>new Promise((resolve,reject)=>{const n=++id;pending.set(n,{resolve,reject});ws.send(JSON.stringify({id:n,method,params}));});
 await call('Page.enable');const results=[];
 for(const width of [320,375,390,430]){
  await call('Emulation.setDeviceMetricsOverride',{width,height:760,deviceScaleFactor:1,mobile:true});await call('Page.navigate',{url:pathToFileURL(htmlPath).href});
  for(let i=0;i<60;i++){const r=await call('Runtime.evaluate',{expression:'document.readyState',returnByValue:true});if(r.result.value==='complete')break;await new Promise(resolve=>setTimeout(resolve,100));}
  await call('Runtime.evaluate',{expression:'document.fonts.ready',awaitPromise:true});
  const m=await call('Runtime.evaluate',{expression:`(()=>{const e=document.querySelector('[data-tagline]'),r=document.createRange();r.selectNodeContents(e);const lines=[...new Set([...r.getClientRects()].map(x=>Math.round(x.top)))];return{width:innerWidth,tagline:e.textContent,lines:lines.length,overflow:document.documentElement.scrollWidth>innerWidth,textClipped:e.scrollWidth>e.clientWidth};})()`,returnByValue:true});
  const metrics=m.result.value;if(!metrics||metrics.width!==width||metrics.lines!==1||metrics.overflow||metrics.textClipped)throw Error('Layout check failed:'+JSON.stringify(metrics));
  const shot=await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});const file=`home-hero-${width}.png`;fs.writeFileSync(path.join(out,file),Buffer.from(shot.data,'base64'));results.push({...metrics,file});
 }
 fs.writeFileSync(path.join(out,'validation.json'),JSON.stringify({kind:'Source-rendered browser emulation; not physical iPhone proof',health:'Unavailable readings; existing default goals, no fabricated activity',heroSourceSHA256:createHash('sha256').update(fs.readFileSync(path.join(appRoot,'HomeHero.tsx'))).digest('hex'),photoSource:photoURL,results},null,2)+'\n');
 console.log(JSON.stringify(results));
}finally{ws?.close();chrome.kill('SIGTERM');}
