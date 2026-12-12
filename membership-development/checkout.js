'use strict';
const form = document.querySelector('#signin');
const membership = document.querySelector('#membership');
const status = document.querySelector('#status');
const access = document.querySelector('#access');
const plans = document.querySelector('#plans');
const signIn = form.querySelector('button');
let config;
let token;
let requestId;
let planKey;

async function json(url, options) {
  const response = await fetch(url, { ...options, cache: 'no-store', redirect: 'error' });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error?.message || 'Request failed.');
  return body;
}

async function refresh() {
  const currentToken = token;
  const result = await json('/api/membership/entitlement', {
    headers: { authorization: 'Bearer ' + currentToken }
  });
  if (token !== currentToken) return;
  access.textContent = result.hasAccess ? 'All Access is active.' : 'All Access is inactive.';
  plans.hidden = !!result.hasAccess;
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  signIn.disabled = true;
  try {
    const { email, password } = Object.fromEntries(new FormData(form));
    const session = await json(config.supabaseUrl + '/auth/v1/token?grant_type=password', {
      method: 'POST', headers: { apikey: config.publishableKey, 'content-type': 'application/json' },
      body: JSON.stringify({ email, password })
    });
    token = session.access_token;
    form.reset();
    await refresh();
    form.hidden = true;
    membership.hidden = false;
    status.textContent = '';
  } catch {
    token = undefined;
    status.textContent = 'Unable to sign in or read membership. Check your staging account and try again.';
  } finally {
    signIn.disabled = false;
  }
});

document.querySelector('#refresh').onclick = () => refresh().catch(() => {
  status.textContent = 'Membership status is temporarily unavailable.';
});
document.querySelector('#signout').onclick = () => {
  token = requestId = planKey = undefined;
  membership.hidden = true;
  form.hidden = false;
  status.textContent = 'Signed out.';
};
plans.onclick = async event => {
  if (!event.target.dataset.plan || !token) return;
  const buttons = [...plans.querySelectorAll('button')];
  buttons.forEach(button => { button.disabled = true; });
  if (planKey !== event.target.dataset.plan || !requestId) requestId = crypto.randomUUID();
  planKey = event.target.dataset.plan;
  const currentToken = token;
  try {
    const result = await json('/api/membership/checkout', {
      method: 'POST', headers: { authorization: 'Bearer ' + currentToken, 'content-type': 'application/json' },
      body: JSON.stringify({ planKey, requestId })
    });
    const checkoutUrl = new URL(result.checkoutUrl);
    if (checkoutUrl.origin !== 'https://checkout.stripe.com') throw new Error('Unexpected checkout destination.');
    if (token === currentToken) location.assign(checkoutUrl);
  } catch (error) {
    status.textContent = error.message;
  } finally {
    buttons.forEach(button => { button.disabled = false; });
  }
};

json('/api/membership/staging-config').then(value => {
  if (value.supabaseUrl !== 'https://ugznzecwljhfblnxeorw.supabase.co' || !value.publishableKey?.startsWith('sb_publishable_')) throw new Error();
  config = value;
  signIn.disabled = false;
  const result = new URLSearchParams(location.search).get('membership');
  if (result === 'success') status.textContent = 'Checkout returned. Sign in to check activation.';
  if (result === 'cancelled') status.textContent = 'Checkout was canceled.';
  if (location.search) history.replaceState(null, '', location.pathname);
}).catch(() => { status.textContent = 'Staging checkout is unavailable.'; });
