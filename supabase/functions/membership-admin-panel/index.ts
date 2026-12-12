import { createMembershipAdminPanelHandler } from '../_shared/membership-admin-panel.mjs';

const handler = createMembershipAdminPanelHandler({ env: {
  SUPABASE_URL: Deno.env.get('SUPABASE_URL'),
  SUPABASE_SERVICE_ROLE_KEY: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || Deno.env.get('SUPABASE_SECRET_KEY'),
  SUPABASE_ANON_KEY: Deno.env.get('SUPABASE_ANON_KEY') || Deno.env.get('SUPABASE_PUBLISHABLE_KEY'),
  SOULANOVA_MEMBERSHIP_MODE: Deno.env.get('SOULANOVA_MEMBERSHIP_MODE'),
  SOULANOVA_CHECKOUT_ORIGIN: Deno.env.get('SOULANOVA_CHECKOUT_ORIGIN'),
  STRIPE_SECRET_KEY: Deno.env.get('STRIPE_SECRET_KEY')
} });
Deno.serve(handler);
