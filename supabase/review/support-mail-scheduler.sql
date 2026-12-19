-- Production-only support notification retry. The two named Vault entries
-- are provisioned securely before this script is applied. The worker key has
-- only the authority to drain the private support notification outbox.
begin;
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;
grant usage on schema cron to postgres;
grant all privileges on all tables in schema cron to postgres;

do $$
begin
  if (select count(*) from vault.secrets where name in ('soulanova-support-mail-worker','soulanova-support-mail-apikey'))<>2 then
    raise exception 'Support mail scheduler credentials must be provisioned first';
  end if;
end;
$$;

create function soulanova_support.retry_due_mail() returns void
language plpgsql security definer set search_path = '' as $$
begin
  -- Quiet when there is no work, so the cron schedule makes no idle API calls.
  if exists(select 1 from soulanova_support.mail where
    (state='pending' and next_attempt_at<=now() and attempts<5) or (state='sending' and lease_until<now())) then
    perform net.http_post(
      url:='https://dscbavbnlubfmfhudqwy.supabase.co/functions/v1/support-center?action=drain',
      headers:=jsonb_build_object('Content-Type','application/json',
        'apikey',(select decrypted_secret from vault.decrypted_secrets where name='soulanova-support-mail-apikey'),
        'x-soulanova-support-worker',(select decrypted_secret from vault.decrypted_secrets where name='soulanova-support-mail-worker')),
      body:='{}'::jsonb,timeout_milliseconds:=60000);
  end if;
end;
$$;
revoke all on function soulanova_support.retry_due_mail() from public, anon, authenticated;
select cron.schedule('soulanova-support-mail-retry','*/5 * * * *','select soulanova_support.retry_due_mail();');
commit;
