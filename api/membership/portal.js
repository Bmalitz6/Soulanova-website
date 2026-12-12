'use strict';

const {
  createCustomerPortalHandler, createProviderClients, createSupabaseMembershipStore, readSandboxConfig
} = require('../../lib/membership-launch-runtime.cjs');
const { requestFromNode, sendResponse, failure } = require('../../lib/membership-node-route.cjs');

async function route(req, res) {
  try {
    const config = readSandboxConfig(process.env, 'portal');
    if (!config) return failure(res);
    const clients = createProviderClients(config);
    const store = createSupabaseMembershipStore({ config });
    await sendResponse(res, await createCustomerPortalHandler({ config, store, stripe: clients.stripe })(await requestFromNode(req)));
  } catch { failure(res); }
}

module.exports = route;
