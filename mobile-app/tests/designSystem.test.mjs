import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import path from 'node:path';import {createHash} from 'node:crypto';
import {programVisualSource} from './support/programVisualSource.mjs';
const files=['SoulStrengthScreen.tsx','SoulStretchScreen.tsx','MeditationScreen.tsx','TaiChiMemberExperience.tsx','SoulWalkScreen.tsx','FreeWalkScreen.tsx','SoulSafe.tsx','DashboardScreen.tsx','DashboardSettings.tsx','MemberScreen.tsx','NotificationsSettingsScreen.tsx','SoulFuelScreen.tsx','GuidedStrengthWorkout.tsx'];
const v=programVisualSource();const {colors,minimumTouch}=v.load('design/tokens.ts');const {premiumStyles,roleStyles}=v.load('design/styles.ts');
const nodes=n=>Array.isArray(n)?n.flatMap(nodes):!n||typeof n!=='object'?[]:[n,...nodes(n.props?.children)];
const text=n=>typeof n==='string'?n:Array.isArray(n)?n.map(text).join(''):n&&typeof n==='object'?text(n.props?.children):'';
function contrast(a,b){const lum=hex=>{const c=hex.match(/\w\w/g).map(v=>parseInt(v,16)/255).map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4);return c[0]*.2126+c[1]*.7152+c[2]*.0722;};const x=lum(a.slice(1)),y=lum(b.slice(1));return(Math.max(x,y)+.05)/(Math.min(x,y)+.05);}

test('shared roles preserve layout and leave danger/disabled/media states unchanged',()=>{
 const input={card:{marginTop:9,width:'48%',backgroundColor:'#F00'},error:{color:'#9B3030'},disabled:{opacity:.4},video:{backgroundColor:'#000',aspectRatio:16/9}};
 const before=structuredClone(input),after=premiumStyles(input,{card:'surface'});assert.deepEqual(input,before);assert.notEqual(after,input);assert.equal(after.card.marginTop,9);assert.equal(after.card.width,'48%');assert.equal(after.card.borderRadius,20);assert.deepEqual(after.error,input.error);assert.deepEqual(after.video,input.video);assert.equal(after.disabled.opacity,.4);
 assert.equal(Object.isFrozen(colors),true);assert.equal(minimumTouch,44);
 for(const role of ['primary','secondary','back','input','tab'])assert.ok(roleStyles[role].minHeight>=44,role);
});

test('core text meets AA and shared typography preserves native scaling without caps',()=>{
 for(const [foreground,background]of [[colors.ink,colors.canvas],[colors.muted,colors.surface],[colors.teal,colors.surface],[colors.onDark,colors.forest],[colors.plum,colors.surface],[colors.blue,colors.surface]])assert.ok(contrast(foreground,background)>=4.5,foreground);
 assert.ok(contrast(colors.controlBorder,colors.surface)>=3);assert.equal(roleStyles.input.fontSize,16);
 for(const file of ['design/ProgramHero.tsx','YogaDiscoveryScreen.tsx'])assert.doesNotMatch(fs.readFileSync(file,'utf8'),/allowFontScaling=\{false\}|maxFontSizeMultiplier/);
});

test('program/account/settings surfaces adopt explicit shared presentation roles',()=>{
 for(const file of files){const s=fs.readFileSync(file,'utf8');assert.match(s,/import \{ premiumStyles \} from '\.\/design\/styles'/,file);assert.match(s,/StyleSheet\.create\(premiumStyles\(/,file);}
 const s=fs.readFileSync('NotificationsSettingsScreen.tsx','utf8');assert.match(s,/day: \{ width: 44, height: 44/);assert.match(s,/days: \{[^}]*flexWrap:'wrap'/);
});

test('premium Yoga preserves36 read-only workouts and exact movement ordering with expansion/collapse',()=>{
 const source=programVisualSource(320,568);const catalog=source.load('yogaMobileCatalog.ts');assert.equal(catalog.CHAIR_YOGA_PLAYBACK_AVAILABLE,false);
 let tree=source.render('YogaDiscoveryScreen.tsx',{onBack(){}});assert.ok(nodes(tree).some(n=>n.props?.testID==='program-hero'));assert.match(text(tree),/Chair Yoga with Miriam/);
 for(const [label,loops]of [['Beginner',2],['Intermediate',3],['Advanced',4]]){
  nodes(tree).find(n=>n.props?.accessibilityRole==='tab'&&n.props.accessibilityLabel.startsWith(label)).props.onPress();tree=source.render('YogaDiscoveryScreen.tsx',{onBack(){}});
  const list=nodes(tree).filter(n=>n.props?.accessibilityLabel?.includes('Show movement order'));assert.equal(list.length,12);list[0].props.onPress();tree=source.render('YogaDiscoveryScreen.tsx',{onBack(){}});
  const level=catalog.CHAIR_YOGA_LEVELS.find(l=>l.name===label);assert.equal(level.loopCount,loops);const copy=text(tree);let previous=-1;
  for(const id of level.workouts[0].movementIds){const offset=copy.indexOf(catalog.movementName(id),previous+1);assert.ok(offset>previous);previous=offset;}
  nodes(tree).find(n=>n.props?.accessibilityState?.expanded===true).props.onPress();tree=source.render('YogaDiscoveryScreen.tsx',{onBack(){}});assert.ok(!nodes(tree).some(n=>n.props?.accessibilityState?.expanded===true));
 }
 assert.ok(!nodes(tree).some(n=>['VideoView','Video','CameraView'].includes(n.type)));assert.doesNotMatch(fs.readFileSync('design/ProgramHero.tsx','utf8'),/assets\/|https?:|\.mp4|\.mp3/);
});

test('review-only graphics proposal uses exact source polygon coordinates without inventing course features',()=>{
 const base=path.resolve('../docs/mobile-design-system-review-2026-11-14/course-graphics-proposal');const evidence=JSON.parse(fs.readFileSync(path.join(base,'source-evidence.json'),'utf8'));
 for(const row of evidence){const bytes=fs.readFileSync(`soulgolf/canonical/src/data/otterkill/maps/hole-${row.hole}.json`);assert.equal(createHash('sha256').update(bytes).digest('hex'),row.geometrySHA256);const data=JSON.parse(bytes);const svg=fs.readFileSync(path.join(base,`hole-${row.hole}-source-geometry-proposal.svg`),'utf8');const paths=[...svg.matchAll(/<path d="([^"]+)"/g)];assert.equal(paths.length,data.shapes.length);data.shapes.forEach((shape,i)=>{const actual=paths[i][1].match(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi).map(Number);assert.deepEqual(actual,shape.rings.flat(2));});}
 assert.match(fs.readFileSync(path.join(base,'index.html'),'utf8'),/not aerial photography/);
});

test('Watch mode buttons use native icons, selected state and no GPS/session/data actions',()=>{
 const source=fs.readFileSync('../watchos/SoulWalkWatchView.swift','utf8');const component=source.slice(source.indexOf('struct SoulWatchModePicker'));
 assert.match(component,/symbol:"flag.fill"/);assert.match(component,/symbol:"figure.walk"/);assert.match(component,/Current mode/);assert.doesNotMatch(component,/workout\.start|acquire|sendGolf|golfDistance|distanceYards/);
 assert.match(source,/if workout.state == \.ready/);assert.match(source,/SoulWatchAction\(title:"Pause",symbol:"pause.fill"/);
});
