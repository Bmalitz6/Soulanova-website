'use strict';
const {createEntitlementHandler} = require('../../packages/membership-api-contract/index.cjs');
const {readSandboxConfig,createSupabaseMembershipStore} = require('../../lib/membership-launch-runtime.cjs');
const {requestFromNode,sendResponse,failure} = require('../../lib/membership-node-route.cjs');
module.exports = async function route(req,res) {
 try {
  const config=readSandboxConfig(require('../../lib/membership-staging-origin.cjs')(process.env),'entitlement');if(!config)return failure(res);
  const store=createSupabaseMembershipStore({config});
  const handler=createEntitlementHandler({verifyBearerToken:async token=>({id:await store.verifiedUser(token)}),findEntitlement:id=>store.findActiveEntitlement(id)});
  await sendResponse(res,await handler(await requestFromNode(req)));
 }catch{failure(res);}
};
