begin;
do $$
declare
  administrator uuid; member uuid; stranger uuid; tid uuid:=gen_random_uuid(); guest uuid:=gen_random_uuid();
  sample jsonb; card jsonb; jobs jsonb; job jsonb; message_id uuid:=gen_random_uuid();
  test_png text:='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jH1sAAAAASUVORK5CYII=';
begin
  select member_id into administrator from public.membership_admin_roles where role_key='platform_admin' and revoked_at is null limit 1;
  select id into member from auth.users where id<>administrator and email is not null limit 1;
  select id into stranger from auth.users where id not in (administrator,member) and email is not null limit 1;
  if administrator is null or member is null or stranger is null then raise exception 'Smoke test requires existing isolated account identities'; end if;
  if exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname like 'soulanova_support_%'
    and (has_function_privilege('anon',p.oid,'EXECUTE') or has_function_privilege('authenticated',p.oid,'EXECUTE') or not has_function_privilege('service_role',p.oid,'EXECUTE'))) then
    raise exception 'Support RPC has incorrect privileges';
  end if;
  if has_table_privilege('authenticated','soulanova_support.tickets','SELECT') or has_table_privilege('anon','soulanova_support.attachments','SELECT') then raise exception 'Private data is accessible'; end if;
  sample:=public.soulanova_support_submit(member,'support-smoke@example.invalid',tid,'watch','Test pairing','Screenshot and scoring test','ios','1.0.0','246',repeat('a',64),jsonb_build_array(jsonb_build_object('mime','image/png','data',test_png)));
  if sample->>'status'<>'open' or sample->>'attachmentCount'<>'1' then raise exception 'Submission failed'; end if;
  card:=public.soulanova_support_submit(member,'support-smoke@example.invalid',tid,'watch','Test pairing','Screenshot and scoring test','ios','1.0.0','246',repeat('a',64),'[]');
  if card->>'reference'<>sample->>'reference' or (select count(*) from soulanova_support.mail where ticket_id=tid)<>2 then raise exception 'Idempotency failed'; end if;
  card:=public.soulanova_support_submit(null,'support-guest-smoke@example.invalid',guest,'login','Login problem','Guest submission test','website',null,null,repeat('b',64),'[]');
  if card->>'status'<>'open' then raise exception 'Guest submission failed'; end if;
  card:=public.soulanova_support_list(member,false,null,null,null,0);
  if jsonb_array_length(card->'tickets')<>1 or (card->'tickets'->0)?'email' then raise exception 'Member list scope failed'; end if;
  begin
    perform public.soulanova_support_detail(stranger,false,tid);
    raise exception 'Unauthorized detail succeeded';
  exception when sqlstate 'P0001' then if sqlerrm<>'SUPPORT_NOT_FOUND' then raise; end if; end;
  begin
    perform public.soulanova_support_list(member,true,null,null,null,0);
    raise exception 'Unauthorized administrator list succeeded';
  exception when sqlstate 'P0001' then if sqlerrm<>'SUPPORT_FORBIDDEN' then raise; end if; end;
  card:=public.soulanova_support_detail(administrator,true,tid);
  if card->>'email'<>'support-smoke@example.invalid' or card->'attachments'->0->>'mime'<>'image/png' then raise exception 'Admin detail failed'; end if;
  card:=public.soulanova_support_attachment(member,false,tid,1);
  if card->>'data'<>test_png then raise exception 'Screenshot bytes changed'; end if;
  card:=public.soulanova_support_reply(administrator,true,tid,message_id,'Thank you, we are investigating.');
  if card->>'status'<>'in_progress' or jsonb_array_length(card->'messages')<>1 then raise exception 'Administrator reply failed'; end if;
  card:=public.soulanova_support_reply(administrator,true,tid,message_id,'Thank you, we are investigating.');
  if jsonb_array_length(card->'messages')<>1 then raise exception 'Reply idempotency failed'; end if;
  card:=public.soulanova_support_update(administrator,tid,'resolved',(card->>'version')::integer);
  if card->>'status'<>'resolved' then raise exception 'Resolution failed'; end if;
  card:=public.soulanova_support_reply(member,false,tid,gen_random_uuid(),'I still need help.');
  if card->>'status'<>'open' or card?'mail' or jsonb_array_length(card->'messages')<>2 then raise exception 'Member follow-up scope failed'; end if;
  jobs:=public.soulanova_support_queue(tid);
  if jsonb_array_length(jobs)<>5 then raise exception 'Mail outbox must contain five notices'; end if;
  if jsonb_array_length(public.soulanova_support_queue(tid))<>0 then raise exception 'Claimed notices were delivered twice'; end if;
  job:=jobs->0;
  if not public.soulanova_support_finish_mail((job->>'id')::uuid,(job->>'lease')::uuid,true) then raise exception 'Mail lease completion failed'; end if;
  if public.soulanova_support_finish_mail((job->>'id')::uuid,(job->>'lease')::uuid,true) then raise exception 'Stale mail lease accepted'; end if;
end;
$$;
select 'Support scope, submission, screenshot, reply, status, retry and mail lease passed' as result;
rollback;
