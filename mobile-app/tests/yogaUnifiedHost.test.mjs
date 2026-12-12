import test from 'node:test';
import assert from 'node:assert/strict';
import {mountedGolfHarness,cards,clickCard,nodes} from './support/golfMountedHost.mjs';
const text=tree=>nodes(tree).map(n=>typeof n.props?.children==='string'?n.props.children:'').join(' ');

test('unified Yoga navigation preserves Golf-first order, returns to Programs and clears on logout',async()=>{
 const h=mountedGolfHarness();await h.app.flush();
 assert.deepEqual(cards(h.app.tree).slice(0,2).map(n=>n.props.item.title),['SoulGolf','SoulWalk']);
 clickCard(cards(h.app.tree).find(n=>n.props.item.title==='Yoga'));await h.app.flush();
 const discovery=nodes(h.app.tree).find(n=>n.type?.name==='YogaDiscoveryScreen');assert.ok(discovery);
 discovery.props.onBack();await h.app.flush();assert.ok(cards(h.app.tree).some(n=>n.props.item.title==='Yoga'));
 clickCard(cards(h.app.tree).find(n=>n.props.item.title==='Yoga'));await h.app.flush();
 h.auth(null);await h.app.flush();assert.equal(nodes(h.app.tree).some(n=>n.type?.name==='YogaDiscoveryScreen'),false);assert.equal(h.calls.nativeGPS,0);h.app.dispose();
});

test('actual discovery renders three levels, twelve workouts per level and ordered read-only movement details',async()=>{
 const h=mountedGolfHarness();let backed=false;
 const screen=h.renderer(h.module('YogaDiscoveryScreen.tsx').default,{onBack:()=>{backed=true;}});await screen.flush();
 for(const level of ['Beginner','Intermediate','Advanced']){
  nodes(screen.tree).find(n=>n.props?.accessibilityRole==='tab'&&n.props.accessibilityLabel.startsWith(level)).props.onPress();await screen.flush();
  const workouts=nodes(screen.tree).filter(n=>n.props?.accessibilityRole==='button'&&n.props.accessibilityLabel?.includes('Show movement order'));
  assert.equal(workouts.length,12);workouts[0].props.onPress();await screen.flush();
  assert.ok(nodes(screen.tree).some(n=>n.props?.accessibilityState?.expanded===true));
  assert.match(text(screen.tree),/Discovery only. Videos are not yet available./);
  assert.equal(nodes(screen.tree).filter(n=>['Video','VideoView','WebView'].includes(n.type)).length,0);
 }
 nodes(screen.tree).find(n=>n.props?.accessibilityLabel==='Back to programs').props.onPress();assert.equal(backed,true);
 assert.equal(h.calls.nativeGPS,0);screen.dispose();h.app.dispose();
});

test('authorized owner preview enters the real Chair Yoga player and hides stale coming-soon copy',async()=>{
 const h=mountedGolfHarness();let opened=false;
 const screen=h.renderer(h.module('YogaDiscoveryScreen.tsx').default,{onBack(){},onOpenChairYoga:()=>{opened=true;}});await screen.flush();
 assert.ok(!nodes(screen.tree).some(n=>n.type?.name==='StatusPill'));
 assert.doesNotMatch(text(screen.tree),/Videos coming soon|Videos are not yet available/);
 const entry=nodes(screen.tree).find(n=>n.props?.accessibilityRole==='button'&&text(n).includes('Open Chair Yoga preview'));
 assert.ok(entry);entry.props.onPress();assert.equal(opened,true);screen.dispose();h.app.dispose();
});
