import { createMembershipInvitationAcceptHandler } from "../_shared/membership-invitation-accept.mjs";

Deno.serve(createMembershipInvitationAcceptHandler({
  env: (name: string) => Deno.env.get(name) ?? "",
}));
