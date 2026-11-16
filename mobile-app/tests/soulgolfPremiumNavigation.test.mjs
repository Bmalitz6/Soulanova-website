import fs from 'node:fs';
import {createHash} from 'node:crypto';
import test from 'node:test';
import {programVisualSource} from './support/programVisualSource.mjs';
import assert from 'node:assert/strict';
import {mountedGolfHarness,cards,clickCard,nodes} from './support/golfMountedHost.mjs';
const text=n=>nodes(n).filter(x=>x.type==='Text').flatMap(x=>x.props.children).join(' ');
test('premium Golf Home reuses four approved photo tiles and each reaches its destination without GPS',async()=>{
 const h=mountedGolfHarness({restoredScreens:true});let host;
 try{await h.app.flush();clickCard(cards(h.app.tree)[0]);await h.app.flush();host=h.renderer(h.hostComponent(),h.app.tree.props);await host.flush();const nav=host.tree.props.children.props;assert.equal(nav.controller.getSnapshot().view,'home');await nav.controller.open('home');const C=h.module('soulgolf/SoulGolfClubhouse.tsx').SoulGolfClubhouse;
 const tree=C({enabled:true,onChoose:x=>nav.controller.open(x)}),photos=nodes(tree).filter(x=>x.type?.name==='PhotoFeature');assert.deepEqual(photos.map(x=>x.props.label),['Play a Round','Tee Times','Explore Courses','My Golf Bag']);for(const [i,dest]of ['gps','tee-times','courses','bag'].entries()){photos[i].props.onPress();await host.flush();assert.equal(nav.controller.getSnapshot().view,dest);}assert.equal(h.calls.nativeGPS,0);
 const play=nav.renderers.GPS({});assert.equal(play.type.name,'SoulGolfPlayScreen');assert.doesNotMatch(text(play),/credits|STRACKA delivery/);const src=programVisualSource();const full=src.expand({type:src.load('soulgolf/SoulGolfPlayScreen.tsx').SoulGolfPlayScreen,props:play.props});assert.match(text(full),/not available yet/);assert.match(text(full),/Explore Courses/);
 }finally{host?.dispose();h.app.dispose();}
});
test('Development route fails closed unless build, setup and current owner all match',async()=>{
 const h=mountedGolfHarness();try{const {canOpenGolfDevelopment:allow}=h.module('soulgolf/developmentAccess.ts');const owner='11111111-1111-4111-8111-111111111111',ref='abcdefghijklmnopqrst',c={development:true,enabled:true,ownerId:owner,memberId:owner,anonymous:false,projectUrl:`https://${ref}.supabase.co`,developmentProjectRef:ref,revision:0};assert.equal(allow(c,true,true),true);for(const context of [undefined,{...c,memberId:'22222222-2222-4222-8222-222222222222'},{...c,anonymous:true},{...c,enabled:false},{...c,development:false}])assert.equal(allow(context,true,true),false);assert.equal(allow(c,false,true),false);assert.equal(allow(c,true,false),false);}finally{h.app.dispose();}
 const f=mountedGolfHarness({restoredScreens:true,deliverySetup:false});let host;try{await f.app.flush();clickCard(cards(f.app.tree)[0]);await f.app.flush();host=f.renderer(f.hostComponent(),f.app.tree.props);await host.flush();const nav=host.tree.props.children.props;assert.equal(nav.developmentAvailable,false);assert.equal(await nav.controller.open('development'),false);assert.equal(nav.controller.getSnapshot().view,'home');assert.equal(f.calls.nativeGPS,0);}finally{host?.dispose();f.app.dispose();}
});
test('default premium Home renders original Clubhouse menu, never the technical Explorer form',()=>{
 const s=programVisualSource(390),{renderSoulGolfNavigation}=s.load('soulgolf/SoulGolfBetaNavigator.tsx'),{SoulGolfClubhouse}=s.load('soulgolf/SoulGolfClubhouse.tsx');let explorer=0;const tree=s.expand(renderSoulGolfNavigation({view:'home',memberReady:true,busy:false,selected:null,message:''},{open:async()=>true,back(){},selectCourse:async()=>false,enableGPS:async()=>false},{Clubhouse:p=>({type:SoulGolfClubhouse,props:p}),CourseExplorer:()=>{explorer++;throw Error('Explorer must not mount on Home');},MyGolfBag:()=>null,GPS:()=>null},true,()=>{},true,false));assert.equal(explorer,0);assert.ok(nodes(tree).some(n=>n.props.testID==='country-club-hero'));assert.equal(nodes(tree).filter(n=>n.type==='TextInput').length,0);assert.match(text(tree),/PLAY · PLAN · REFLECT/);assert.doesNotMatch(text(tree),/credits|connection|STRACKA|search courses/i);assert.match(text(tree),/Explore Courses/);
});

test('restored hero/photo components and decorative images remain identical to recorded original b5bfe35 sources',()=>{
 const proof=JSON.parse(fs.readFileSync('../docs/mobile-integration/previews/soulgolf-original-restoration-2026-11-16/provenance.json','utf8')),raw=fs.readFileSync('soulgolf/canonical/src/components/Premium.tsx','utf8');
 for(const[name,next]of[['CountryClubHero','PhotoFeature'],['PhotoFeature','PageIntro']]){const segment=raw.slice(raw.indexOf('export function '+name),raw.indexOf('export function '+next)).trim();assert.equal(createHash('sha256').update(segment).digest('hex'),proof.components[name].sha256);assert.equal(proof.components[name].matchesOriginal,true);}
 for(const[name,hash]of Object.entries(proof.assetsSHA256))assert.equal(createHash('sha256').update(fs.readFileSync('soulgolf/canonical/assets/premium/'+name+'.webp')).digest('hex'),hash);
});
