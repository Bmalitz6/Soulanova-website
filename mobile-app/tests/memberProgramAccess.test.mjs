import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {hasAuthenticatedMember, parseAllAccessDecision, protectedProgramForScreen} from '../memberProgramAccess.ts';

const protectedScreens = ['walk','fuel','meditation','taichi','strength','stretching','chairYoga','yogaDiscovery','yogaSelection','golf','golfDiagnostics'];

test('all member programs resolve to a shared protected route and unknown screens remain public',()=>{
  for(const screen of protectedScreens)assert.ok(protectedProgramForScreen(screen),`${screen} has a member-access prompt`);
  assert.equal(protectedProgramForScreen('home'),null);
  assert.equal(protectedProgramForScreen('account'),null);
  assert.equal(protectedProgramForScreen('programs'),null);
});

test('shared program gate requires configured Supabase, a real member ID, and a non-anonymous session',()=>{
  assert.equal(hasAuthenticatedMember({clientConfigured:true,memberId:'member-a',anonymous:false}),true);
  assert.equal(hasAuthenticatedMember({clientConfigured:false,memberId:'member-a',anonymous:false}),false);
  assert.equal(hasAuthenticatedMember({clientConfigured:true,memberId:null,anonymous:false}),false);
  assert.equal(hasAuthenticatedMember({clientConfigured:true,memberId:'anonymous',anonymous:true}),false);
});

test('membership RPC response is accepted only for the authenticated member and expected entitlement schema',()=>{
  const valid={schemaVersion:1,memberId:'member-a',entitlementKey:'soulanova_all_access',active:true,accessUntil:'2027-01-01T00:00:00.000Z'};
  assert.deepEqual(parseAllAccessDecision(valid,'member-a'),{status:'active',accessUntil:valid.accessUntil});
  assert.deepEqual(parseAllAccessDecision({...valid,active:false},'member-a'),{status:'inactive'});
  assert.deepEqual(parseAllAccessDecision({...valid,memberId:'member-b'},'member-a'),{status:'invalid'});
  assert.deepEqual(parseAllAccessDecision({...valid,entitlementKey:'other'},'member-a'),{status:'invalid'});
  assert.deepEqual(parseAllAccessDecision({...valid,schemaVersion:2},'member-a'),{status:'invalid'});
  assert.deepEqual(parseAllAccessDecision({...valid,accessUntil:'not-a-date'},'member-a'),{status:'invalid'});
  assert.deepEqual(parseAllAccessDecision(null,'member-a'),{status:'invalid'});
});

test('App applies the same gate before all program render branches and closes protected screens at auth changes',()=>{
  const app=readFileSync(new URL('../App.tsx',import.meta.url),'utf8');
  assert.match(app,/protectedProgramForScreen\(screen\)/);
  assert.match(app,/soulanova_get_my_all_access/);
  assert.match(app,/memberAccess\?\.status!==\'active\'/);
  assert.match(app,/parseAllAccessDecision\(data, currentId\)/);
  assert.match(app,/MemberProgramAccessPrompt/);
  assert.match(app,/setScreen\(current=>appleMembershipEnabled&&current==='account'\?'account':nextId\?'home':current==='account'\?'account':'home'\)/);
});
