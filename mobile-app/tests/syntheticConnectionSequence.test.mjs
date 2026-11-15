import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
// Execute real component/hooks with fixture-only lifecycle. No network/auth/secrets.
function setup({failure=false,pending=false}={}){
 const cells=[],effects=[];let index=0,listener,finish,disposed=0,received=0,enrolled=0;const callbacks=[];
 const React={createElement:(type,props,...children)=>({type,props:{...props,children}}),useState(initial){const i=index++;if(!(i in cells))cells[i]=initial;return[cells[i],v=>{cells[i]=v;}];},useRef(value){const i=index++;if(!(i in cells))cells[i]={current:value};return cells[i];},useCallback:f=>f,useEffect:f=>{if(!effects.length)effects.push(f);}};
 const native={AppState:{addEventListener(_event,f){listener=f;return{remove(){}};}},View:'View',Text:'Text',TextInput:'TextInput',Pressable:'Pressable'};
 const module={exports:{}};const js=ts.transpileModule(fs.readFileSync('soulgolf/SoulGolfConnectionSetup.tsx','utf8'),{compilerOptions:{jsx:ts.JsxEmit.React,module:ts.ModuleKind.CommonJS,esModuleInterop:true}}).outputText;
 new Function('require','module','exports',js)(id=>id==='react'?{__esModule:true,default:React,...React}:native,module,module.exports);
 const createConnection=onClear=>{callbacks.push(onClear);return{async prepareInstallation(){},async enrollSynthetic(code){assert.ok(code.startsWith('SYNTHETIC'));enrolled++;},session:{async receiveForLocalReview(){received++;if(pending)await new Promise(resolve=>{finish=resolve;});if(failure)throw Error('Synthetic failure');},async reviewLocally(review){return review({publicId:'DEMO-course-group',courses:[{name:'DEMO course',tees:[{holes:Array(18).fill({})}]}]});}},dispose(){disposed++;onClear();}};};
 const render=()=>{index=0;return module.exports.SoulGolfConnectionSetup({createConnection});};
 const nodes=n=>!n||typeof n!=='object'?[]:[n,...(n.props.children??[]).flat(Infinity).flatMap(nodes)];
 const find=label=>nodes(render()).find(n=>n.props.accessibilityLabel===label);
 const message=()=>nodes(render()).find(n=>n.props.accessibilityLiveRegion==='polite').props.children.flat().join('');
 render();const unmount=effects[0]();const flush=()=>new Promise(resolve=>setImmediate(resolve));
 const pair=async()=>{find('Temporary pairing code').props.onChangeText('SYNTHETIC-code-01234567890123456789012345');find('Pair this iPhone for synthetic testing').props.onPress();await flush();assert.match(message(),/Paired/);};
 return{pair,message,find,flush,background:()=>listener('background'),complete:()=>finish(),unmount,callbacks,counts:()=>({disposed,received,enrolled})};
}
test('successful pair/test keeps PASS after secure disposal',async()=>{const x=setup();await x.pair();x.find('Run one fictional course HTTPS test').props.onPress();await x.flush();assert.match(x.message(),/^PASS/);assert.deepEqual(x.counts(),{enrolled:1,received:1,disposed:1});assert.equal(x.find('Run one fictional course HTTPS test').props.disabled,true);x.callbacks[0]();assert.match(x.message(),/^PASS/);x.unmount();});
test('failed test keeps honest failure instead of cleanup prompt; no retry',async()=>{const x=setup({failure:true});await x.pair();x.find('Run one fictional course HTTPS test').props.onPress();await x.flush();assert.match(x.message(),/^Connection test unavailable/);assert.equal(x.counts().received,1);assert.equal(x.counts().disposed,1);x.unmount();});
test('background clears immediately; late response cannot report PASS',async()=>{const x=setup({pending:true});await x.pair();x.find('Run one fictional course HTTPS test').props.onPress();await x.flush();x.background();assert.match(x.message(),/^Connection cleared/);x.complete();await x.flush();assert.match(x.message(),/^Connection cleared/);assert.equal(x.counts().disposed,1);x.unmount();});
test('old callback cannot clear newly paired connection',async()=>{const x=setup();await x.pair();await x.pair();x.callbacks[0]();assert.match(x.message(),/^Paired/);x.background();assert.match(x.message(),/^Connection cleared/);x.unmount();});
