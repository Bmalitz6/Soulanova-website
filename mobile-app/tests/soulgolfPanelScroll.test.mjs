import { Buffer } from 'node:buffer';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
const require = createRequire(import.meta.url);
let source = fs.readFileSync(new URL('../soulgolf/SoulGolfBetaEntry.tsx', import.meta.url), 'utf8');
source=source.replace("import {colors,radii,typography,spacing,minimumTouch} from '../design/tokens';","const colors={canvas:'#F7F8F5',teal:'#086B63',surface:'#fff',muted:'#52685D'},radii={card:20},typography={body:{fontSize:14,lineHeight:21}},spacing={lg:16,md:12,sm:8,xs:4},minimumTouch=44;");
source = source.replace("from 'react';", `from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)};`).replace("import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';", "const Pressable='Pressable', ScrollView='ScrollView', Text='Text', View='View', StyleSheet={create:x=>x};");
const { SoulGolfCanonicalPanel } = await import('data:text/javascript;base64,' + Buffer.from(ts.transpileModule(source, {compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React}}).outputText).toString('base64'));
test('Bag host retains a bounded native scroll viewport with keyboard dismissed and all rows/confirmation in scroll content', () => {
  // Structural regression: the old plain View fails this without any keyboard interaction.
  // This does not simulate native gestures or replace physical iPhone acceptance.
  const rows = Array.from({length:14}, (_, i) => ({club:i}));
  const confirmation = {control:'Confirm session-only bag'};
  let back = false;
  const panel = SoulGolfCanonicalPanel({title:'My Golf Bag',children:[...rows, confirmation],onBack:()=>{back=true;}});
  const backButton = panel.props.children[0].props.children[0], heading = panel.props.children[1], scroll = panel.props.children.find(n=>n?.type==='ScrollView');
  assert.equal(scroll.type, 'ScrollView');
  assert.equal(panel.props.style.flex, 1);
  assert.equal(scroll.props.style.flex, 1);
  assert.equal(scroll.props.style.minHeight, 0);
  assert.equal(scroll.props.scrollEnabled, undefined); // Native default enabled, independent of keyboard state.
  assert.equal(scroll.props.keyboardShouldPersistTaps, 'handled');
  assert.equal(scroll.props.keyboardDismissMode, 'on-drag');
  assert.equal(scroll.props.nestedScrollEnabled, true);
  assert.ok(scroll.props.contentContainerStyle.paddingBottom >= 44);
  assert.deepEqual(scroll.props.children, [...rows, confirmation]);
  assert.equal(scroll.props.style.height, undefined);
  assert.equal(scroll.props.contentContainerStyle.flex, undefined);
  assert.equal(heading.props.children, 'My Golf Bag');
  backButton.props.onPress(); assert.equal(back,true);
});
