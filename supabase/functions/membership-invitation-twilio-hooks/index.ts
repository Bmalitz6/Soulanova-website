import { createMembershipInvitationTwilioHooks } from "../_shared/membership-invitation-twilio-hooks.mjs";

const handler = createMembershipInvitationTwilioHooks({
  env: (name: string) => Deno.env.get(name) ?? "",
});

Deno.serve(handler);
