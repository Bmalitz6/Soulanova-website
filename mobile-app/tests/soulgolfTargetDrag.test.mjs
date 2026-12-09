import test from 'node:test';import assert from 'node:assert/strict';import {programVisualSource} from './support/programVisualSource.mjs';
test('target gesture locks the camera before movement, updates geographic points continuously and restores gestures on release',async()=>{const {createTargetDrag}=programVisualSource().load('soulgolf/satellite/targetDrag.ts'),calls=[],chosen=[],drag=createTargetDrag({coordinate:async p=>{calls.push(p);return{latitude:41+p.y/100000,longitude:-74+p.x/100000};},choose:p=>chosen.push(p),lock:v=>calls.push(v),size:()=>({width:300,height:500})});assert.equal(drag.begin({x:100,y:200}),true);assert.equal(calls[0],true);await drag.move(20,30);await drag.move(-10,50);assert.equal(chosen.length,2);assert.deepEqual(calls[1],{x:120,y:230});assert.deepEqual(calls[2],{x:90,y:250});drag.end();assert.equal(calls.at(-1),false);await drag.move(1,1);assert.equal(chosen.length,2);});
test('late native unprojection cannot overwrite a newer target, released gesture, invalid coordinate or replaced hole',async()=>{const {createTargetDrag}=programVisualSource().load('soulgolf/satellite/targetDrag.ts'),pending=[],chosen=[],drag=createTargetDrag({coordinate:()=>new Promise(resolve=>pending.push(resolve)),choose:p=>chosen.push(p),lock(){},size:()=>({width:300,height:500})});drag.begin({x:100,y:200});const a=drag.move(1,1),b=drag.move(2,2);pending[1]({latitude:41.2,longitude:-74});await b;pending[0]({latitude:41.1,longitude:-74});await a;assert.equal(chosen.length,1);assert.equal(chosen[0].latitude,41.2);const c=drag.move(3,3);drag.end();pending[2]({latitude:41.3,longitude:-74});await c;assert.equal(chosen.length,1);drag.begin({x:100,y:200});const d=drag.move(4,4);pending[3]({latitude:NaN,longitude:0});await d;assert.equal(chosen.length,1);drag.end();assert.equal(drag.begin({x:NaN,y:0}),false);});

test('continuous drag advances when another native projection is already pending', async () => {
  const {createTargetDrag}=programVisualSource().load('soulgolf/satellite/targetDrag.ts');
  const pending=[], chosen=[];
  const drag=createTargetDrag({
    coordinate:()=>new Promise(resolve=>pending.push(resolve)),
    choose:p=>chosen.push(p.latitude), lock(){}, size:()=>({width:300,height:500}),
  });
  drag.begin({x:100,y:200});
  const first=drag.move(0,1), second=drag.move(0,2);
  pending[0]({latitude:41.1,longitude:-74});
  await first;
  assert.deepEqual(chosen,[41.1]);
  pending[1]({latitude:41.2,longitude:-74});
  await second;
  assert.deepEqual(chosen,[41.1,41.2]);
  drag.end();
});
