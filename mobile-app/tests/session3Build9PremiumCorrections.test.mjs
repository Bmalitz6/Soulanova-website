import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';

test('Home and Dashboard share the authenticated member-scoped health refresh and ring readers',()=>{
 const home=fs.readFileSync('HomeHero.tsx','utf8');
 const dashboard=fs.readFileSync('DashboardScreen.tsx','utf8');
 for(const source of [home,dashboard]){
  assert.match(source,/useDashboardHealth\(userId,process\.env\.EXPO_PUBLIC_SOULGOLF_OWNER_USER_ID\?\?null\)/);
  assert.match(source,/activityRingReadings\(/);assert.match(source,/activityRingGoals\(/);
  assert.match(source,/<ActivityRings snapshot=\{snapshot\} goals=\{goals\}/);
 }
});

test('Release course thumbnails require field-test flag, owner authorization, and current member session',()=>{
 const host=fs.readFileSync('soulgolf/SoulGolfHostScreen.tsx','utf8');
 const screen=fs.readFileSync('soulgolf/memberCourses/MemberCoursesScreen.tsx','utf8');
 const selection=fs.readFileSync('soulgolf/memberCourses/CourseSelectionView.tsx','utf8');
 const thumb=fs.readFileSync('soulgolf/memberCourses/CourseThumbnail.tsx','utf8');
 assert.match(host,/ownerLayoutsAllowed=\(__DEV__\|\|process\.env\.EXPO_PUBLIC_SOULGOLF_OWNER_FIELD_TEST==='true'\)[\s\S]*canOpenGolfOwnerPreview\(layoutOwner\)[\s\S]*runtime\?\.auth\.isCurrent\(\)===true[\s\S]*currentMemberId\(\)===memberId/);
 assert.match(screen,/ownerLayoutsAllowed=\{ownerLayoutsAllowed\}/);
 assert.match(selection,/ownerLayoutsAllowed=\{ownerLayoutsAllowed\}/);
 assert.match(thumb,/fairwayMapperCourseThumbnailLayout\(course\)/,
  'attributed course thumbnails render from public directory geometry without owner-only detail access');
 assert.match(screen,/fairwayMapperLayout\(state\.selected,ownerLayoutsAllowed\)/,
  'full course geometry remains behind the current member/owner layout checks');
});

test('SoulWalk uses the approved premium photographic hero and keeps its four functional destinations',()=>{
 const source=fs.readFileSync('SoulWalkScreen.tsx','utf8');
 const premium=fs.readFileSync('PremiumUI.tsx','utf8');
 const hero=fs.readFileSync('assets/premium/approved-reference/hero-photo-crops/soulwalk-approved-hero.png');
 assert.match(source,/<PremiumHeader onBack=.*backLabel="Programs"/);
 assert.match(source,/<PremiumHero source=\{require\('\.\/assets\/premium\/approved-reference\/hero-photo-crops\/soulwalk-approved-hero\.png'\)\} title="SoulWalk" eyebrow="MOVE WITH PURPOSE"/);
 for(const icon of ['walk-outline','headset-outline','shield-checkmark-outline','stats-chart-outline'])assert.match(source,new RegExp(`WalkNavTile icon="${icon}"`));
 assert.match(source,/Today&apos;s Activity/);assert.match(source,/Guided SoulWalk/);assert.match(source,/SoulSafe/);
 assert.match(premium,/Soulanova\. It’s good for the soul\./);
 assert.equal(createHash('sha256').update(premium).digest('hex'),'867b327113db83116433c70e9c1b3e4cf48d922ab0e2d70426e60338c6989be3');
 assert.equal(createHash('sha256').update(hero).digest('hex'),'b90d32c40a90ff16cf913ee27aedfca6b2b73044682bc7e078dfee2df30588b6');
});
