import test from 'node:test';
import assert from 'node:assert/strict';
import {mountedGolfHarness,cards,clickCard} from './support/golfMountedHost.mjs';
const A='11111111-1111-4111-8111-111111111111';
test('invalid contexts keep owner-only Golf entry closed while preserving public program cards',async()=>{for(const settings of [{enabled:false},{development:false},{user:null},{user:{id:A,is_anonymous:true}},{projectRef:''},{projectUrl:'https://dscbavbnlubfmfhudqwy.supabase.co',projectRef:'dscbavbnlubfmfhudqwy'},{projectUrl:'http://abcdefghijklmnopqrst.supabase.co'}]){const h=mountedGolfHarness(settings);try{await h.app.flush();const list=cards(h.app.tree);assert.deepEqual(list.slice(0,2).map(n=>n.props.item.title),['SoulGolf','SoulWalk']);assert.equal(list.some(n=>n.props.item.title==='Chair Yoga with Miriam'),false);const button=clickCard(list[0]);assert.equal(button.props.accessibilityLabel,'SoulGolf Beta');assert.notEqual(button.props.disabled,true);list[0].props.onOpen('SoulGolf');await h.app.flush();assert.notEqual(h.app.tree.type?.name,'SoulGolfHostScreen',JSON.stringify(settings));}finally{h.app.dispose();}}});
test('actual verified owner handler mounts HostScreen and Back returns to Programs',async()=>{const h=mountedGolfHarness();try{await h.app.flush();clickCard(cards(h.app.tree)[0]);await h.app.flush();assert.equal(h.app.tree.type?.name,'SoulGolfHostScreen');assert.ok(h.calls.verified>0);h.app.tree.props.onBack();await h.app.flush();assert.equal(cards(h.app.tree)[0].props.item.title,'SoulGolf');assert.equal(h.calls.nativeGPS,0);}finally{h.app.dispose();}});
test('actual host logout/account switch unmounts Golf and disables prior owner entry',async()=>{const h=mountedGolfHarness();try{await h.app.flush();clickCard(cards(h.app.tree)[0]);await h.app.flush();assert.equal(h.app.tree.type?.name,'SoulGolfHostScreen');h.auth(null);await h.app.flush();assert.notEqual(h.app.tree.type?.name,'SoulGolfHostScreen');h.auth({id:'22222222-2222-4222-8222-222222222222'});await h.app.flush();const button=clickCard(cards(h.app.tree)[0]);assert.notEqual(button.props.disabled,true);assert.notEqual(h.app.tree.type?.name,'SoulGolfHostScreen');}finally{h.app.dispose();}});
test('late owner verification never interrupts a newly selected SoulWalk screen',async()=>{const h=mountedGolfHarness();try{await h.app.flush();let resolve;h.deferVerification(()=>new Promise(r=>resolve=r));const list=cards(h.app.tree);clickCard(list[0]);clickCard(list[1]);await h.app.flush();assert.equal(h.app.tree.type?.name,'SoulWalkScreen');resolve({data:{user:{id:A}}});await h.app.flush();assert.equal(h.app.tree.type?.name,'SoulWalkScreen');}finally{h.app.dispose();}});
test('mounted HostScreen creates the real controller, switches sections, and clears on logout without native GPS',async()=>{const h=mountedGolfHarness();let child;try{await h.app.flush();clickCard(cards(h.app.tree)[0]);await h.app.flush();child=h.renderer(h.hostComponent(),h.app.tree.props);await child.flush();const navigator=child.tree.props.children;assert.equal(navigator.type?.name,'SoulGolfBetaNavigator');assert.equal(navigator.props.syntheticOnly,true);const controller=navigator.props.controller;assert.equal(controller.getSnapshot().memberReady,true);await controller.open('courses');assert.equal(controller.getSnapshot().view,'courses');await controller.open('bag');assert.equal(controller.getSnapshot().view,'bag');h.visibility('background');h.auth(null);await h.app.flush();assert.equal(controller.getSnapshot().memberReady,false);assert.equal(h.calls.nativeGPS,0);}finally{child?.dispose();h.app.dispose();}});

test('server-side member mismatch or anonymous result never opens the route despite local owner session',async()=>{for(const user of [{id:A,is_anonymous:true},{id:'22222222-2222-4222-8222-222222222222'}]){const h=mountedGolfHarness();try{await h.app.flush();h.deferVerification(async()=>({data:{user}}));clickCard(cards(h.app.tree)[0]);await h.app.flush();assert.notEqual(h.app.tree.type?.name,'SoulGolfHostScreen');}finally{h.app.dispose();}}});
test('mounted authenticated Golf Bag verifies cloud save/readback and removes DEMO messaging only after verification',async()=>{const h=mountedGolfHarness();let child;try{await h.app.flush();clickCard(cards(h.app.tree)[0]);await h.app.flush();child=h.renderer(h.hostComponent(),h.app.tree.props);await child.flush();let navigator=child.tree.props.children;let panel=navigator.props.renderers.MyGolfBag();assert.equal(panel.type.name,'PersistentBagPanel');assert.equal(panel.props.state.phase,'ready');assert.equal(panel.props.state.confirmedSave,false);await panel.props.onSave([{id:'iron-7',name:'7 Iron',carryYards:140}]);await child.flush();navigator=child.tree.props.children;panel=navigator.props.renderers.MyGolfBag();assert.equal(panel.props.state.confirmedSave,true);assert.deepEqual(panel.props.clubs,[{id:'iron-7',name:'7 Iron',carryYards:140}]);assert.deepEqual(h.bag().clubs,panel.props.clubs);assert.equal(h.calls.bag.filter(x=>x.name==='soulgolf_get_bag').length,2);h.auth(null);await assert.rejects(panel.props.onSave([]));}finally{child?.dispose();h.app.dispose();}});

test('App unmount cancels a pending owner entry verification',async()=>{const h=mountedGolfHarness();await h.app.flush();let resolve;h.deferVerification(()=>new Promise(r=>resolve=r));clickCard(cards(h.app.tree)[0]);h.app.dispose();resolve({data:{user:{id:A}}});await h.app.flush();assert.notEqual(h.app.tree.type?.name,'SoulGolfHostScreen');});

test('production Golf Bag saves on device and Home counts visible saved rounds',async()=>{
  let rounds=[];
  let savedBag=null;
  const phoneStorage={
    async readPhoneFieldRounds({memberScope}){
      assert.equal(memberScope,A);
      return {schemaVersion:'soulanova.phone-field-rounds.v1',memberScope,rounds};
    },
    async readGolfBagSnapshot(memberScope){
      assert.equal(memberScope,A);
      return savedBag;
    },
    async replaceGolfBagSnapshot(memberScope,expected,next){
      assert.equal(memberScope,A);
      if(savedBag!==expected)return false;
      savedBag=next;
      return true;
    },
  };
  const h=mountedGolfHarness({development:false,productionGolf:true,
    projectUrl:'https://dscbavbnlubfmfhudqwy.supabase.co',phoneStorage});
  const {newManualFieldRound}=h.module('soulgolf/fieldRound.ts');
  const visible=newManualFieldRound(A,9,'2026-12-24T12:00:00.000Z','keep0001');
  const hidden=newManualFieldRound(A,9,'2026-12-24T13:00:00.000Z','hide0001');
  rounds=[visible,{...hidden,deletion:{requestedAt:'2026-12-24T14:00:00.000Z',status:'pending'}}];

  const hostProps={currentMemberId:()=>A,onBack:()=>{}};
  let host=h.renderer(h.hostComponent(),hostProps);
  try{
    await host.flush();
    await host.tree.props.children.props.controller.open('home');
    await host.flush();
    const {renderers}=host.tree.props.children.props;
    const home=renderers.Clubhouse({enabled:true,onChoose(){}});
    assert.equal(home.props.roundHistorySummary,'1 round saved on this iPhone.');
    assert.equal(renderers.RoundOverview(false).props.loadRoundHistory,undefined);

    const bag=renderers.MyGolfBag();
    assert.equal(bag.props.state.phase,'ready');
    assert.equal(bag.props.onDevice,true);
    const clubs=[{id:'iron-7',name:'7 Iron',carryYards:140}];
    await bag.props.onSave(clubs);
    assert.deepEqual(JSON.parse(savedBag).clubs,clubs);
    assert.equal(h.calls.bag.length,0);

    host.dispose();
    host=h.renderer(h.hostComponent(),hostProps);
    await host.flush();
    assert.deepEqual(host.tree.props.children.props.renderers.MyGolfBag().props.clubs,clubs);
    assert.equal(rounds[1].deletion.status,'pending');
  }finally{host.dispose();h.app.dispose();}
});
