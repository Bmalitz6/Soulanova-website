import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import { shouldCreateSupabaseClient } from '../supabaseEnvironment.ts';

const require=createRequire(import.meta.url);
const {assertReleaseSupabaseConfiguration}=require('../config/supabaseReleaseConfig.cjs');

const publicKeyFixture = 'publishable-key-fixture';

test('production refuses the known Development Supabase project even if local env files supply it', () => {
  assert.equal(shouldCreateSupabaseClient({
    isDevelopment: false,
    url: 'https://rhkaerduobytsmezllpe.supabase.co',
    publishableKey: publicKeyFixture,
  }), false);
});

test('development still accepts the Development Supabase project', () => {
  assert.equal(shouldCreateSupabaseClient({
    isDevelopment: true,
    url: 'https://rhkaerduobytsmezllpe.supabase.co',
    publishableKey: publicKeyFixture,
  }), true);
});

test('production accepts the configured production project and requires both variables', () => {
  assert.equal(shouldCreateSupabaseClient({
    isDevelopment: false,
    url: 'https://dscbavbnlubfmfhudqwy.supabase.co',
    publishableKey: publicKeyFixture,
  }), true);
  assert.equal(shouldCreateSupabaseClient({
    isDevelopment: false,
    url: 'https://another-project.supabase.co',
    publishableKey: publicKeyFixture,
  }), false);
  assert.equal(shouldCreateSupabaseClient({ isDevelopment: false, url: undefined, publishableKey: publicKeyFixture }), false);
  assert.equal(shouldCreateSupabaseClient({ isDevelopment: false, url: 'https://example.supabase.co', publishableKey: undefined }), false);
  assert.equal(shouldCreateSupabaseClient({ isDevelopment: false, url: 'not a URL', publishableKey: publicKeyFixture }), false);
});

test('Development also fails closed if either configured Supabase client variable is missing',()=>{
  const url='https://rhkaerduobytsmezllpe.supabase.co';
  assert.equal(shouldCreateSupabaseClient({isDevelopment:true,url,publishableKey:undefined}),false);
  assert.equal(shouldCreateSupabaseClient({isDevelopment:true,url:undefined,publishableKey:publicKeyFixture}),false);
});

test('release archive configuration requires the complete project-matched Supabase client config',()=>{
 const base={NODE_ENV:'production',EXPO_PUBLIC_SUPABASE_URL:'https://rhkaerduobytsmezllpe.supabase.co',EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY:publicKeyFixture,EXPO_PUBLIC_SOULGOLF_OWNER_PREVIEW:'true'};
 assert.deepEqual(assertReleaseSupabaseConfiguration(base),{release:true,configured:true,environment:'development'});
 assert.deepEqual(assertReleaseSupabaseConfiguration({...base,EXPO_PUBLIC_SOULGOLF_OWNER_PREVIEW:undefined,EAS_BUILD_PROFILE:'development'}),{release:true,configured:true,environment:'development'});
 assert.throws(()=>assertReleaseSupabaseConfiguration({...base,EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY:''}),/EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY/);
 assert.throws(()=>assertReleaseSupabaseConfiguration({...base,EXPO_PUBLIC_SUPABASE_URL:''}),/EXPO_PUBLIC_SUPABASE_URL/);
 assert.throws(()=>assertReleaseSupabaseConfiguration({...base,EXPO_PUBLIC_SUPABASE_URL:'https://dscbavbnlubfmfhudqwy.supabase.co'}),/Development environment/);
});

test('the Xcode Release bundling phase blocks owner-field archives missing Development Supabase configuration',()=>{
 const project=readFileSync(new URL('../ios/mobileapp.xcodeproj/project.pbxproj',import.meta.url),'utf8');
 assert.match(project,/development-owner-field-test/);
 assert.match(project,/EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY/);
 assert.match(project,/Owner-field archive is missing verified Development Supabase client configuration/);
});

test('member sign-in keeps missing configuration details out of customer messaging',()=>{
  const source=readFileSync(new URL('../MemberScreen.tsx',import.meta.url),'utf8');
 assert.match(source,/Account sign-in is temporarily unavailable/);
 assert.doesNotMatch(source,/EXPO_PUBLIC_SUPABASE_URL|EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY|Metro|service-role key/);
  assert.doesNotMatch(source,/eyJ[A-Za-z0-9_-]{30,}/);
});

test('member TestFlight profile requires the Development Supabase project',()=>{
  const env={
    EAS_BUILD_PROFILE:'internal-testflight',
    EXPO_PUBLIC_SOULANOVA_CHANNEL:'internal-beta',
    EXPO_PUBLIC_SUPABASE_URL:'https://rhkaerduobytsmezllpe.supabase.co',
    EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'fixture-key',
  };
  assert.equal(assertReleaseSupabaseConfiguration(env).environment,'development');
  assert.throws(()=>assertReleaseSupabaseConfiguration({
    ...env,EXPO_PUBLIC_SUPABASE_URL:'https://dscbavbnlubfmfhudqwy.supabase.co',
  }),/does not match.*Development/);
});
