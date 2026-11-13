import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import { shouldCreateSupabaseClient } from '../supabaseEnvironment.ts';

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

test('Member sign-in explains missing Development Metro config without exposing credentials',()=>{
  const source=readFileSync(new URL('../MemberScreen.tsx',import.meta.url),'utf8');
  assert.match(source,/EXPO_PUBLIC_SUPABASE_URL/);
  assert.match(source,/EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY/);
  assert.match(source,/restart Metro/);
  assert.match(source,/service-role key/);
  assert.doesNotMatch(source,/eyJ[A-Za-z0-9_-]{30,}/);
});
