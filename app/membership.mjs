const formatter = new Intl.NumberFormat('en-US', {style:'currency', currency:'USD'});
const planNames = {soulanova_monthly:'Monthly', soulanova_annual:'Annual'};

function loadAttempt(memberId, offer) {
  try {
    const attempt = JSON.parse(sessionStorage.getItem('soulanova-checkout:' + memberId));
    if (attempt?.offer === offer && Object.hasOwn(planNames, attempt.planKey)
      && typeof attempt.requestId === 'string' && attempt.expiresAt > Date.now()) return attempt;
  } catch {
    // Checkout still works when browser storage is unavailable.
  }
  return null;
}

function saveAttempt(memberId, attempt) {
  try {
    const key = 'soulanova-checkout:' + memberId;
    if (attempt) sessionStorage.setItem(key, JSON.stringify(attempt));
    else sessionStorage.removeItem(key);
  } catch {
    // Stripe and the billing service still enforce one checkout per account.
  }
}

export function mountMembership(client, config, panel) {
  const stateText = panel.querySelector('[data-membership-status]');
  const plansNode = panel.querySelector('[data-membership-plans]');
  const refreshButton = panel.querySelector('[data-membership-refresh]');
  const appLink = panel.querySelector('[data-membership-download]');
  const endpoint = new URL('/functions/v1/membership-production-checkout', config.url);
  const returnUrl = new URL(location.href);
  const outcome = returnUrl.searchParams.get('membership');
  let checkingPayment = outcome === 'success';
  let paymentChecks = 0;
  let timer;
  let session = null;
  let view = null;
  let busy = false;
  let revision = 0;

  async function request(current, body) {
    const response = await fetch(endpoint, {
      method: body ? 'POST' : 'GET',
      headers: {
        authorization: 'Bearer ' + current.access_token,
        apikey: config.publishableKey,
        ...(body ? {'content-type':'application/json'} : {})
      },
      ...(body ? {body:JSON.stringify(body)} : {}),
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(20000)
    });
    const data = await response.json();
    if (!response.ok || data.version !== 1) {
      const error = new Error(data.error?.message || 'Membership is temporarily unavailable. Please try again.');
      error.code = data.error?.code;
      throw error;
    }
    return data;
  }

  function showPlans() {
    const offer = view.offer;
    const attempt = loadAttempt(session.user.id, offer);
    plansNode.replaceChildren(...view.plans.map(plan => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'action';
      const resume = attempt?.planKey === plan.key ? 'Resume ' : '';
      button.textContent = resume + planNames[plan.key] + ' · '
        + formatter.format(plan.amountCents / 100) + ' / ' + plan.interval;
      button.disabled = busy;
      button.addEventListener('click', () => void startCheckout(plan.key, offer));
      return button;
    }));
  }

  async function refresh() {
    if (!session || busy) return;
    clearTimeout(timer);
    const current = session;
    const currentRevision = revision;
    refreshButton.disabled = true;
    try {
      const data = await request(current);
      if (currentRevision !== revision) return;
      if (typeof data.active !== 'boolean' || !['standard','friends_30'].includes(data.offer)
        || !Array.isArray(data.plans) || !data.plans.length || !data.plans.every(plan =>
          Object.hasOwn(planNames, plan.key) && Number.isInteger(plan.amountCents)
          && plan.amountCents > 0 && ['month','year'].includes(plan.interval))) {
        throw new Error('Membership details could not be verified. Please refresh.');
      }
      view = data;
      panel.hidden = false;
      appLink.hidden = !data.active;
      refreshButton.hidden = data.active;
      if (data.active) {
        saveAttempt(current.user.id, null);
        checkingPayment = false;
        plansNode.replaceChildren();
        stateText.textContent = 'All Access is active. Sign in to the Soulanova app with this account.';
        return;
      }
      if (checkingPayment) {
        plansNode.replaceChildren();
        stateText.textContent = 'Waiting for payment confirmation. This page updates when All Access is active.';
        if (++paymentChecks <= 8) timer = setTimeout(() => void refresh(), 3500);
        return;
      }
      const summary = data.offer === 'friends_30'
        ? 'Your approved Friends & Family discount is included in the prices below.'
        : 'Choose a monthly or annual All Access membership.';
      stateText.textContent = outcome === 'cancelled' ? 'Checkout was canceled. ' + summary : summary;
      showPlans();
    } catch {
      if (currentRevision !== revision) return;
      view = null;
      plansNode.replaceChildren();
      if (!panel.hidden || outcome) {
        panel.hidden = false;
        refreshButton.hidden = false;
        stateText.textContent = 'Membership status is temporarily unavailable. Please refresh in a moment.';
      }
    } finally {
      if (currentRevision === revision) refreshButton.disabled = false;
    }
  }

  async function startCheckout(planKey, offer) {
    if (!session || busy || view?.active || view?.offer !== offer) return;
    const current = session;
    const currentRevision = revision;
    const previous = loadAttempt(current.user.id, offer);
    const requestId = previous?.planKey === planKey ? previous.requestId : crypto.randomUUID();
    busy = true;
    refreshButton.disabled = true;
    showPlans();
    stateText.textContent = 'Opening secure Stripe Checkout…';
    const pending = {planKey, offer, requestId, expiresAt:Date.now() + 30 * 60 * 1000};
    if (!previous || previous.planKey === planKey) saveAttempt(current.user.id, previous || pending);
    try {
      const data = await request(current, {
        planKey, requestId, ...(offer === 'friends_30' ? {offer} : {})
      });
      if (currentRevision !== revision) return;
      const destination = new URL(data.checkoutUrl);
      const expiresAt = Date.parse(data.expiresAt);
      if (destination.origin !== 'https://checkout.stripe.com' || destination.username || destination.password
        || !Number.isFinite(expiresAt) || expiresAt <= Date.now()) throw new Error('The checkout link could not be verified.');
      saveAttempt(current.user.id, {...pending, expiresAt});
      location.assign(destination.href);
    } catch (error) {
      if (currentRevision !== revision) return;
      if (error.code === 'ALREADY_SUBSCRIBED' || error.code === 'FRIENDS_OFFER_NOT_AVAILABLE') {
        saveAttempt(current.user.id, null);
        busy = false;
        await refresh();
      } else {
        stateText.textContent = error.code === 'DUPLICATE_SUBSCRIPTION' || error.code === 'CHECKOUT_ALREADY_OPEN'
          ? 'A checkout is already open. Resume it to continue, or contact support if you need help.'
          : error.message || 'Checkout is temporarily unavailable. Please try again.';
      }
    } finally {
      if (currentRevision === revision) {
        busy = false;
        refreshButton.disabled = false;
        if (view && !view.active && !checkingPayment) showPlans();
      }
    }
  }

  refreshButton.addEventListener('click', () => void refresh());
  client.auth.onAuthStateChange((_event, next) => {
    const memberChanged = session?.user?.id !== next?.user?.id;
    if (memberChanged && session) checkingPayment = false;
    session = next;
    if (!memberChanged) return;
    revision += 1;
    clearTimeout(timer);
    view = null;
    busy = false;
    paymentChecks = 0;
    panel.hidden = true;
    appLink.hidden = true;
    plansNode.replaceChildren();
    if (session) queueMicrotask(() => void refresh());
  });
}
