'use strict';

const DEVELOPMENT_SUPABASE_URL = 'https://rhkaerduobytsmezllpe.supabase.co';
const PRODUCTION_SUPABASE_URL = 'https://dscbavbnlubfmfhudqwy.supabase.co';

/**
 * Release JavaScript bundles must receive their public Supabase client config
 * during bundling. These values are public client configuration, never service
 * role credentials. The helper returns presence/target metadata only.
 */
function assertReleaseSupabaseConfiguration(env = process.env) {
  const isRelease = env.NODE_ENV === 'production' || Boolean(env.EAS_BUILD_PROFILE);
  if (!isRelease) return Object.freeze({ release: false, configured: null });

  const url = env.EXPO_PUBLIC_SUPABASE_URL;
  const key = env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const missing = [];
  if (typeof url !== 'string' || !url.trim()) missing.push('EXPO_PUBLIC_SUPABASE_URL');
  if (typeof key !== 'string' || !key.trim()) missing.push('EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY');
  if (missing.length) {
    throw new Error(`Release JavaScript bundle is missing required Supabase client configuration: ${missing.join(', ')}`);
  }

  const ownerFieldDevelopment = env.EXPO_PUBLIC_SOULGOLF_OWNER_PREVIEW === 'true' ||
    env.SOULGOLF_CACHE_SIGNER_ENV === 'development-owner-field-test' ||
    env.EXPO_PUBLIC_BUILD_ENVIRONMENT === 'Development · owner field' ||
    env.EAS_BUILD_PROFILE === 'development' || env.EAS_BUILD_PROFILE === 'preview' ||
    env.EAS_BUILD_PROFILE === 'tablet-preview' ||
    env.EAS_BUILD_PROFILE === 'internal-testflight';
  const expectedUrl = ownerFieldDevelopment ? DEVELOPMENT_SUPABASE_URL : PRODUCTION_SUPABASE_URL;
  if (url !== expectedUrl) {
    throw new Error(`Release Supabase URL does not match the selected ${ownerFieldDevelopment ? 'Development' : 'Production'} environment.`);
  }

  return Object.freeze({ release: true, configured: true, environment: ownerFieldDevelopment ? 'development' : 'production' });
}

module.exports = { assertReleaseSupabaseConfiguration };
