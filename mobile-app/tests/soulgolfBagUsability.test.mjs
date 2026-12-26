import test from 'node:test';
import assert from 'node:assert/strict';
import {programVisualSource} from './support/programVisualSource.mjs';

const props=(overrides={})=>({clubs:[],unit:'yd',onSave:async()=>{},stickySave:true,saveVerified:false,...overrides});
function walk(value,out=[]){if(Array.isArray(value))value.forEach(child=>walk(child,out));else if(value&&typeof value==='object'){out.push(value);walk(value.props?.children,out);}return out;}
const texts=tree=>walk(tree).filter(node=>node.type==='Text').map(node=>node.props.children).flat(Infinity).filter(value=>typeof value==='string').join(' ');
const input=(tree,label)=>walk(tree).find(node=>node.type==='TextInput'&&node.props.accessibilityLabel===label);
const renderBag=(source,bagProps)=>source.expand({type:source.load('soulgolf/canonical/src/components/Bag.tsx').Bag,props:bagProps});

test('one focus selects the carry value, opens unselected club field, and automatically selects that club',()=>{
  const source=programVisualSource();
  const bag=props({clubs:[{id:'driver',name:'Driver',carryYards:215}]});
  let tree=renderBag(source,bag);
  let driver=input(tree,'Carry yards for Driver');
  assert.equal(driver.props.value,'215');
  assert.equal(driver.props.selectTextOnFocus,true);
  assert.equal(driver.props.keyboardType,'decimal-pad');
  let wood=input(tree,'Carry yards for 3 Wood');
  assert.equal(wood.props.editable,true);
  wood.props.onFocus();
  tree=renderBag(source,bag);
  const counter=walk(tree).find(node=>node.type==='Text'&&JSON.stringify(node.props.children).includes('/14'));
  assert.deepEqual(counter.props.children,[2,'/14']);
  wood=input(tree,'Carry yards for 3 Wood');
  assert.equal(wood.props.value,'');
  assert.equal(wood.props.selectTextOnFocus,true);
});

test('compact instructions, 44-point rows and sticky verified Save remain keyboard-safe',()=>{
  const source=programVisualSource();
  const tree=renderBag(source,props({saveVerified:true}));
  const all=walk(tree);
  assert.match(texts(tree),/Select your clubs and enter your carry distances\./);
  assert.doesNotMatch(texts(tree),/Putter counts|Leave unmeasured carries blank/);
  assert.match(texts(tree),/Golf Bag saved\./);
  const inputStyle=input(tree,'Carry yards for Driver').props.style;
  assert.ok(inputStyle.some(style=>style?.minHeight===44));
  const row=all.find(node=>node.type==='View'&&Array.isArray(node.props.style)&&node.props.style.some(style=>style?.minHeight===44));
  assert.ok(row);
  const avoid=all.find(node=>node.type==='KeyboardAvoidingView');
  assert.equal(avoid.props.behavior,'padding');
  const children=avoid.props.children;
  assert.equal(children[0].type,'ScrollView');
  const footer=children[1];
  assert.equal(footer.type,'View');
  assert.match(texts(footer),/Save My Bag/);
  assert.match(texts(footer),/Golf Bag saved\./);
});

test('editing a previously verified bag hides the saved check until the next verified save',()=>{
  const source=programVisualSource();
  const bag=props({clubs:[{id:'driver',name:'Driver',carryYards:215}],saveVerified:true});
  let tree=renderBag(source,bag);
  assert.match(texts(tree),/Golf Bag saved\./);
  input(tree,'Carry yards for Driver').props.onChangeText('220');
  tree=renderBag(source,bag);
  assert.doesNotMatch(texts(tree),/Golf Bag saved\./);
});

test('device Golf Bag rejects stale saves and keeps member snapshots separate',async()=>{
  const {createDeviceMemberBag}=programVisualSource().load('soulgolf/touchTarget/deviceMemberBag.ts');
  const snapshots=new Map();
  const storage={
    async readGolfBagSnapshot(memberId){return snapshots.get(memberId)??null;},
    async replaceGolfBagSnapshot(memberId,expected,next){
      if((snapshots.get(memberId)??null)!==expected)return false;
      snapshots.set(memberId,next);
      return true;
    },
  };
  let current='member-a';
  const first=createDeviceMemberBag(current,()=>current,storage);
  const second=createDeviceMemberBag(current,()=>current,storage);
  const initial=await second.read();
  const clubs=[{id:'driver',name:'Driver',carryYards:215}];
  await first.save(clubs,initial.revision);
  await assert.rejects(second.save([],initial.revision),/bag changed/i);

  current='member-b';
  await assert.rejects(first.read(),/Account changed/);
  const other=createDeviceMemberBag(current,()=>current,storage);
  assert.deepEqual((await other.read()).clubs,[]);
  assert.deepEqual(JSON.parse(snapshots.get('member-a')).clubs,clubs);
});
