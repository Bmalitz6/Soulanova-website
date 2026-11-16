import test from 'node:test';
import {programVisualSource} from './support/programVisualSource.mjs';
import assert from 'node:assert/strict';
import {mountedGolfHarness,cards,clickCard,nodes} from './support/golfMountedHost.mjs';
const text=n=>nodes(n).filter(x=>x.type==='Text').flatMap(x=>x.props.children).join(' ');
test('premium Golf Home reuses four approved photo tiles and each reaches its destination without GPS',async()=>{
 const h=mountedGolfHarness({restoredScreens:true});let host;
 try{await h.app.flush();clickCard(cards(h.app.tree)[0]);await h.app.flush();host=h.renderer(h.hostComponent(),h.app.tree.props);await host.flush();const nav=host.tree.props.children.props;assert.equal(nav.controller.getSnapshot().view,'courses');await nav.controller.open('home');const C=h.module('soulgolf/SoulGolfClubhouse.tsx').SoulGolfClubhouse;
 const tree=C({enabled:true,onChoose:x=>nav.controller.open(x)}),photos=nodes(tree).filter(x=>x.type?.name==='PhotoFeature');assert.deepEqual(photos.map(x=>x.props.label),['Explore Courses','Tee Times','My Golf Bag','GPS / Play a Round']);for(const [i,dest]of ['courses','tee-times','bag','gps'].entries()){photos[i].props.onPress();await host.flush();assert.equal(nav.controller.getSnapshot().view,dest);}assert.equal(h.calls.nativeGPS,0);
 const play=nav.renderers.GPS({});assert.equal(play.type.name,'SoulGolfPlayScreen');assert.doesNotMatch(text(play),/credits|STRACKA delivery/);const src=programVisualSource();const full=src.expand({type:src.load('soulgolf/SoulGolfPlayScreen.tsx').SoulGolfPlayScreen,props:play.props});assert.match(text(full),/not available yet/);assert.match(text(full),/Explore Courses/);
 }finally{host?.dispose();h.app.dispose();}
});
test('Development route fails closed unless build, setup and current owner all match',async()=>{
 const h=mountedGolfHarness();try{const {canOpenGolfDevelopment:allow}=h.module('soulgolf/developmentAccess.ts');const owner='11111111-1111-4111-8111-111111111111',ref='abcdefghijklmnopqrst',c={development:true,enabled:true,ownerId:owner,memberId:owner,anonymous:false,projectUrl:`https://${ref}.supabase.co`,developmentProjectRef:ref,revision:0};assert.equal(allow(c,true,true),true);for(const context of [undefined,{...c,memberId:'22222222-2222-4222-8222-222222222222'},{...c,anonymous:true},{...c,enabled:false},{...c,development:false}])assert.equal(allow(context,true,true),false);assert.equal(allow(c,false,true),false);assert.equal(allow(c,true,false),false);}finally{h.app.dispose();}
 const f=mountedGolfHarness({restoredScreens:true,deliverySetup:false});let host;try{await f.app.flush();clickCard(cards(f.app.tree)[0]);await f.app.flush();host=f.renderer(f.hostComponent(),f.app.tree.props);await host.flush();const nav=host.tree.props.children.props;assert.equal(nav.developmentAvailable,false);assert.equal(await nav.controller.open('development'),false);assert.equal(nav.controller.getSnapshot().view,'courses');assert.equal(f.calls.nativeGPS,0);}finally{host?.dispose();f.app.dispose();}
});
