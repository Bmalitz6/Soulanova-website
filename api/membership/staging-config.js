'use strict';
const { readSandboxConfig } = require('../../lib/membership-launch-runtime.cjs');

const stagingEnvironment = require('../../lib/membership-staging-origin.cjs');

module.exports = (req, res) => {
  const env = stagingEnvironment(process.env);
  const config = env !== process.env && readSandboxConfig(env, 'checkout');
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'GET') return res.status(405).json({ error: 'METHOD_NOT_ALLOWED' });
  if (!config || !config.supabaseAnonKey.startsWith('sb_publishable_')) {
    return res.status(503).json({ error: 'STAGING_UNAVAILABLE' });
  }
  return res.json({ supabaseUrl: config.supabaseOrigin, publishableKey: config.supabaseAnonKey });
};
