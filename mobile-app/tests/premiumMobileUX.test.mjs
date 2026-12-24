import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {mountedGolfHarness,cards,nodes} from './support/golfMountedHost.mjs';
import {golfVisualSource} from './support/golfVisualSource.mjs';
const copy=n=>typeof n==='string'||typeof n==='number'?String(n):Array.isArray(n)?n.map(copy).join(' '):n&&typeof n==='object'?copy(n.props?.children):'';
const find=(tree,id)=>nodes(tree).find(n=>n.props?.testID===id);

test('SoulGolf program card stays tappable in every auth state and reports owner-gate failures',async()=>{
 for(const enabled of [true,false]){
  const h=mountedGolfHarness({enabled});await h.app.flush();const card=cards(h.app.tree)[0];const tree=card.type(card.props);
  assert.equal(nodes(tree).find(n=>n.type==='ImageBackground').props.source,'approved-hero');
  assert.equal(Boolean(tree.props.disabled),false);assert.equal(typeof tree.props.onPress,'function');
  assert.match(copy(tree),/SoulGolf/);assert.doesNotMatch(copy(tree),/OWNER DEVELOPMENT|PRIVATE BETA|Otterkill OSM/);
  assert.ok(!nodes(tree).some(n=>n.props?.name==='golf-outline'));h.app.dispose();
 }
 const app=fs.readFileSync('App.tsx','utf8');
 assert.match(app,/SoulGolf unavailable/);assert.match(app,/requestGolfDevelopmentMemberEntry\(supabase/);assert.match(app,/canOpenGolfOwnerPreview/);
});

test('logged-out SoulFuel entry points open the shared sign-in gate and do not mount the food diary',async()=>{
 for(const entry of ['tab','program card']){
  const h=mountedGolfHarness({user:null});await h.app.flush();
  if(entry==='tab'){
   const tab=nodes(h.app.tree).find(n=>n.props?.accessibilityRole==='tab'&&n.props?.accessibilityLabel==='SoulFuel');
   assert.ok(tab);assert.equal(tab.props.accessibilityState.selected,false);tab.props.onPress();
  }else{
   const fuel=cards(h.app.tree).find(card=>card.props?.item?.title==='SoulFuel');assert.ok(fuel);
   const fuelButton=nodes(fuel.type(fuel.props)).find(n=>n.type==='TouchableOpacity');assert.ok(fuelButton);fuelButton.props.onPress();
  }
  await h.app.flush();
  const prompt=h.app.tree.type(h.app.tree.props);assert.match(copy(prompt),/Sign in to continue/);assert.match(copy(prompt),/sign in or create an account/i);
  assert.ok(nodes(prompt).some(n=>n.props?.accessibilityRole==='button'&&copy(n)==='Sign in or create account'));
  assert.doesNotMatch(copy(prompt),/Lunch|Nutrition diary|Food diary/);
  h.app.dispose();
 }
});

test('preview keeps room for map artwork and puts hole controls beside it and all18 actual hole-selection handlers remain navigable',()=>{
 for(const width of [320,390,440]){
  const v=golfVisualSource(width,844);let tree=v.explorer();const map=find(tree,'map-viewport');
  assert.ok(map.props.style.height>=440);assert.equal(find(tree,'hole-selector').props.horizontal,true);
  const buttons=nodes(tree).filter(n=>/^hole-\d+$/.test(n.props?.testID??''));assert.equal(buttons.length,18);
  const actions=find(tree,'hole-map-actions');
  assert.ok(find(actions,'next-hole'));
  assert.ok(find(tree,'hole-artwork').props.style.width>=(width-44-actions.props.style.width)*.95);
  for(let hole=1;hole<=18;hole++){
   find(tree,`hole-${hole}`).props.onPress();tree=v.explorer();
   assert.equal(find(tree,`hole-${hole}`).props.accessibilityState.selected,true);
   assert.equal(copy(find(tree,'hole-title')).replace(/\s+/g,' '),`Hole ${String(hole).padStart(2,'0')}`);
  }
  assert.equal(find(tree,'next-hole').props.disabled,true);assert.match(copy(tree),/not surveyed or aerial imagery/);
  assert.doesNotMatch(copy(tree),/PREMIUM P3|Green front\/center\/back|Target -?\d+\./);
 }
});

test('map controls remain44pt, expandable source details honest, and preview never offers live GPS',()=>{
 const v=golfVisualSource();let tree=v.explorer();
 const fit=nodes(tree).find(n=>n.props?.accessibilityLabel==='Fit hole');assert.equal(fit.props.style.width,44);assert.equal(fit.props.style.height,44);
 const details=nodes(tree).find(n=>n.props?.accessibilityRole==='button'&&copy(n).includes('Map details & caddie'));details.props.onPress();tree=v.explorer();
 assert.match(copy(tree),/Green front\/center\/back withheld/);assert.match(copy(tree),/No STRACKA imagery or downloads/);
 assert.ok(!nodes(tree).some(n=>n.props?.accessibilityLabel==='Retry GPS'));
});

test('Home wordmark fits a constrained row without changing hero or Health data source',async()=>{
 const h=mountedGolfHarness();await h.app.flush();const brand=find(h.app.tree,'soulanova-wordmark');
 assert.equal(brand.props.numberOfLines,1);assert.equal(brand.props.adjustsFontSizeToFit,true);assert.ok(brand.props.minimumFontScale>=.75);assert.ok(brand.props.style.lineHeight>brand.props.style.fontSize);
 const header=nodes(h.app.tree).find(n=>n.props?.style?.justifyContent==='space-between'&&n.props.style?.paddingTop!==undefined);assert.ok(header.props.style.paddingTop<20);h.app.dispose();
});

test('Yoga selectors remain accessible and compact, with videos unavailable',async()=>{
 const h=mountedGolfHarness();const view=h.renderer(h.module('YogaDiscoveryScreen.tsx').default,{onBack(){}});await view.flush();
 const tabs=nodes(view.tree).filter(n=>n.props?.accessibilityRole==='tab');assert.equal(tabs.length,3);
 for(const tab of tabs){assert.ok(tab.props.style[0].minHeight>=44);assert.ok(tab.props.style[0].minHeight<70);}
 assert.match(nodes(view.tree).find(n=>n.type?.name==='StatusPill').props.label,/Videos coming soon/);assert.doesNotMatch(copy(view.tree),/movement media remains under review/);view.dispose();h.app.dispose();
});

test('signed-out Yoga discovery explains member access and offers shared sign-in without unlocking Chair Yoga',async()=>{
 const h=mountedGolfHarness();let requested=false;const view=h.renderer(h.module('YogaDiscoveryScreen.tsx').default,{onBack(){},isSignedIn:false,onSignIn(){requested=true;}});await view.flush();
 assert.match(copy(view.tree),/Sign in to access your Soulanova member programs/);
 const action=nodes(view.tree).find(n=>n.props?.accessibilityLabel==='Sign in to your Soulanova account');assert.ok(action);action.props.onPress();assert.equal(requested,true);
 assert.match(copy(view.tree),/Videos are not yet available/);assert.equal(nodes(view.tree).filter(n=>n.props?.accessibilityLabel==='Open Chair Yoga preview').length,0);
 view.dispose();h.app.dispose();
});
