import assert from 'node:assert/strict';
import test from 'node:test';
import {programVisualSource} from './support/programVisualSource.mjs';

function nodes(node) {
  if (Array.isArray(node)) return node.flatMap(nodes);
  if (!node || typeof node !== 'object') return [];
  return [node, ...nodes(node.props?.children)];
}

function text(node) {
  if (Array.isArray(node)) return node.map(text).join(' ');
  return node && typeof node === 'object' ? text(node.props?.children) : String(node ?? '');
}

function accountHarness(auth, signedIn = null) {
  const alerts = [];
  let keyboardDismissals = 0;
  const source = programVisualSource(390, 844, undefined, {
    supabaseBoundary: {supabase: {auth}},
    nativeOverrides: {
      Keyboard: {dismiss: () => { keyboardDismissals++; }},
      Alert: {alert: (...args) => alerts.push(args)},
    },
  });
  const render = () => source.render('MemberScreen.tsx', {
    onBack() {}, emailSignedIn: signedIn, onOpenNotifications() {}, onOpenSupport() {},
  });
  const control = label => nodes(render()).find(node => node.props?.accessibilityLabel === label);
  const button = label => nodes(render()).find(node => node.type === 'TouchableOpacity' && text(node) === label);
  return {render, control, button, alerts, keyboardDismissals: () => keyboardDismissals};
}

test('autofilled credentials submit once and sign-in errors appear beside the form', async () => {
  const calls = [];
  let finish;
  const pending = new Promise(resolve => { finish = resolve; });
  const h = accountHarness({signInWithPassword: credentials => { calls.push(credentials); return pending; }});
  const email = h.control('Email address');
  assert.equal(email.props.autoComplete, 'username');
  assert.equal(h.control('Password').props.autoComplete, 'current-password');
  email.props.onChangeText(' golfer@example.test ');
  h.control('Password').props.onChangeText('synthetic password');
  const signIn = h.button('Sign In').props.onPress;
  const result = signIn();
  await signIn();
  assert.deepEqual(calls, [{email: 'golfer@example.test', password: 'synthetic password'}]);
  assert.equal(h.keyboardDismissals(), 1);
  assert.equal(h.button('Signing in…').props.disabled, true);
  finish({data: {session: null}, error: new Error('Invalid login credentials')});
  await result;
  const rendered = nodes(h.render());
  const errorIndex = rendered.findIndex(node => node.props?.accessibilityRole === 'alert');
  const buttonIndex = rendered.findIndex(node => node.type === 'TouchableOpacity' && text(node) === 'Sign In');
  const settingsIndex = rendered.findIndex(node => node.props?.accessibilityLabel === 'Notifications and reminders');
  assert.ok(errorIndex > buttonIndex && errorIndex < settingsIndex);
  assert.equal(text(rendered[errorIndex]), 'Invalid login credentials');
  assert.equal(rendered[buttonIndex].props.disabled, false);
});

test('password keyboard submits the same flow and a successful sign-in clears the password', async () => {
  let calls = 0;
  const h = accountHarness({signInWithPassword: async () => {
    calls++;
    return {data: {session: {user: {id: 'synthetic'}}}, error: null};
  }});
  h.control('Email address').props.onChangeText('golfer@example.test');
  h.control('Password').props.onChangeText('synthetic password');
  await h.control('Password').props.onSubmitEditing();
  assert.equal(calls, 1);
  assert.equal(h.control('Password').props.value, '');
  assert.match(text(h.render()), /Signed in successfully/);
});

test('signing out of one device uses a local session scope', async () => {
  const scopes = [];
  const h = accountHarness({signOut: async options => { scopes.push(options); return {error: null}; }}, 'golfer@example.test');
  h.button('Sign Out').props.onPress();
  const [, , actions] = h.alerts[0];
  await actions.find(action => action.text === 'Sign Out').onPress();
  assert.deepEqual(scopes, [{scope: 'local'}]);
});
