'use strict';

const {
  createCheckoutHandler, createProviderClients, createSupabaseMembershipStore, readSandboxConfig
} = require('../../lib/membership-launch-runtime.cjs');
const { requestFromNode, sendResponse, failure } = require('../../lib/membership-node-route.cjs');

const stagingOrigin = require('../../lib/membership-staging-origin.cjs');

async function route(req, res) {
  try {
    const config = readSandboxConfig(stagingOrigin(process.env), 'checkout');
    if (!config) return failure(res);
    const clients = createProviderClients(config);
    const store = createSupabaseMembershipStore({ config });
    await sendResponse(res, await createCheckoutHandler({ config, store, stripe: clients.stripe })(await requestFromNode(req)));
  } catch { failure(res); }
}

module.exports = route;
