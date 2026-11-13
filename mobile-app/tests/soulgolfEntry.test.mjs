import { Buffer } from 'node:buffer';
// Synthetic React element/handler checks only. No native renderer, location or network.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import ts from 'typescript';
const require=createRequire(import.meta.url);
let source=fs.readFileSync(new URL('../soulgolf/SoulGolfBetaEntry.tsx',import.meta.url),'utf8');
source=source.replace("import React from 'react';",`import React from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)};`).replace(/import \{[^}]+\} from 'react-native';/,`const Pressable='Pressable',ScrollView='ScrollView',Text='Text',View='View',StyleSheet={create:x=>x};`);
const {SoulGolfBetaEntry,SoulGolfCanonicalPanel}=await import('data:text/javascript;base64,'+Buffer.from(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React}}).outputText).toString('base64'));
function nodes(node){if(!node||typeof node!=='object')return[];return[node,...[node.props?.children].flat(Infinity).flatMap(nodes)];}
test('entry shows Beta and preserves three reusable destination slots with accessible touch targets',()=>{const selected=[],tree=SoulGolfBetaEntry({memberVerified:true,privateBetaAvailable:true,onChoose:x=>selected.push(x),onBack(){}}),all=nodes(tree);assert.ok(all.some(x=>x.props.children==='BETA'));for(const label of ['Course Explorer','My Golf Bag','On-course GPS']){const button=all.find(x=>x.props.accessibilityLabel===label);assert.equal(button.props.accessibilityRole,'button');assert.equal(button.props.disabled,false);button.props.onPress();assert.ok(button.props.style[0].minHeight>=44)}assert.deepEqual(selected,['courses','bag','gps']);});
test('signed-out or unavailable private Beta disables every feature action',()=>{for(const props of [{memberVerified:false,privateBetaAvailable:true},{memberVerified:true,privateBetaAvailable:false}]){let calls=0;const tree=SoulGolfBetaEntry({...props,onChoose(){calls++},onBack(){}});for(const b of nodes(tree).filter(x=>['Course Explorer','My Golf Bag','On-course GPS'].includes(x.props.accessibilityLabel))){assert.equal(b.props.disabled,true);b.props.onPress();}assert.equal(calls,0)}});
test('canonical panel preserves injected existing renderer and Back callback without inventing course content',()=>{let back=0;const child={type:'canonical-slot',props:{}},tree=SoulGolfCanonicalPanel({title:'Course Explorer',children:child,onBack(){back++}});assert.ok(nodes(tree).includes(child));nodes(tree).find(x=>x.props.accessibilityLabel==='Back to SoulGolf Beta').props.onPress();assert.equal(back,1)});

test('mounted synthetic mode discloses session-only Bag and GPS simulation without promising device tracking',()=>{const all=nodes(SoulGolfBetaEntry({syntheticOnly:true,memberVerified:true,privateBetaAvailable:true,onChoose(){},onBack(){}}));assert.ok(all.some(n=>n.props.children==='GPS Simulation'));assert.ok(all.some(n=>typeof n.props.children==='string'&&n.props.children.includes('screen session only')));assert.ok(all.some(n=>typeof n.props.children==='string'&&n.props.children.includes('Live location is disabled')));});
