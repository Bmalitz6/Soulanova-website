import {productionOrigin} from './production-member-access.mjs';

const DEV_REF = 'rhkaerduobytsmezllpe';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const noStore = { 'cache-control': 'no-store', 'content-type': 'application/json' };
const json = (status, body, headers = {}) => new Response(JSON.stringify(body), { status, headers: { ...noStore, ...headers } });
const safeText = value => typeof value === 'string' ? value.trim().slice(0, 120) : '';
const statusOf = value => ['active','billing_issue','grace','canceled','expired','refunded','revoked'].includes(value) ? value : 'unknown';

/** @param {{env?: Record<string, string | undefined>, fetchImpl?: typeof fetch, now?: () => Date}} options */
export function createMembershipAdminPanelHandler({ env = {}, fetchImpl = fetch, now = () => new Date() } = {}) {
  const base = (env?.SUPABASE_URL || '').replace(/\/$/, '');
  const service = env?.SUPABASE_SERVICE_ROLE_KEY || env?.SUPABASE_SECRET_KEY || '';
  const anon = env?.SUPABASE_ANON_KEY || env?.SUPABASE_PUBLISHABLE_KEY || '';
  const allowedOrigin = env?.SOULANOVA_CHECKOUT_ORIGIN || '';
  const live = base === productionOrigin && env.SOULANOVA_MEMBERSHIP_MODE === 'live';
  const sandbox = base === `https://${DEV_REF}.supabase.co` && env.SOULANOVA_MEMBERSHIP_MODE === 'sandbox';
  const validConfig = (() => {
    try {
      const origin = new URL(allowedOrigin);
      return (live || sandbox) && service.length > 20 && anon.length > 15 && origin.protocol === 'https:'
        && origin.origin === allowedOrigin && (!live || allowedOrigin === 'https://www.soulanova.com');
    } catch { return false; }
  })();
  async function supa(path, { method = 'GET', body, headers = {}, auth = service } = {}) {
    const response = await fetchImpl(`${base}${path}`, { method, redirect: 'error', headers: { apikey: auth, authorization: `Bearer ${auth}`, ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const raw = await response.text();
    let data = null; try { data = raw ? JSON.parse(raw) : null; } catch { /* rejected below */ }
    if (!response.ok) throw Object.assign(new Error('upstream'), { status: response.status });
    return { data, response };
  }
  async function audit(actor, subject, requestId, action, state, details = {}) {
    const row = { actor, subject, request_id: requestId, action, outcome: state, details };
    if (state === 'started') {
      const { data } = await supa('/rest/v1/membership_admin_panel_audit', { method: 'POST', body: row, headers: { Prefer: 'return=representation' } });
      if (!Array.isArray(data) || data.length !== 1) throw new Error('audit');
      return data[0].id;
    }
    await supa(`/rest/v1/membership_admin_panel_audit?actor=eq.${actor}&request_id=eq.${requestId}`, { method: 'PATCH', body: { outcome: state, completed_at: now().toISOString() }, headers: { Prefer: 'return=minimal' } });
  }
  async function fetchAdminUser(id) {
    const { data } = await supa(`/auth/v1/admin/users/${encodeURIComponent(id)}`);
    return data?.user || data;
  }
  async function requireAdmin(request) {
    const bearer = /^Bearer ([A-Za-z0-9._~-]{20,})$/.exec(request.headers.get('authorization') || '')?.[1];
    if (!bearer) return { error: json(401, { error: { code: 'AUTH_REQUIRED' } }) };
    const authResponse = await fetchImpl(`${base}/auth/v1/user`, { headers: { apikey: anon, authorization: `Bearer ${bearer}` }, redirect: 'error' });
    if (!authResponse.ok) return { error: json(401, { error: { code: 'INVALID_SESSION' } }) };
    const user = await authResponse.json();
    if (!UUID.test(user?.id || '') || user.is_anonymous === true || !(user.email_confirmed_at || user.confirmed_at)) return { error: json(403, { error: { code: 'EMAIL_CONFIRMATION_REQUIRED' } }) };
    const { data: roles } = await supa(`/rest/v1/membership_admin_roles?member_id=eq.${user.id}&role_key=eq.platform_admin&revoked_at=is.null&select=member_id&limit=2`);
    if (!Array.isArray(roles) || roles.length !== 1 || roles[0].member_id !== user.id) return { error: json(403, { error: { code: 'ADMIN_REQUIRED' } }) };
    return { actor: user, bearer };
  }
  async function memberList(q, limit, actor) {
    const { data } = await supa('/rest/v1/rpc/membership_admin_search_members', { method: 'POST', body: { p_actor: actor, p_query: q, p_limit: limit + 1 } });
    const rows = Array.isArray(data) ? data : [];
    const limited = rows.slice(0, limit);
    const ids = limited.map(u => u.member_id);
    const inIds = ids.length ? `in.(${ids.join(',')})` : 'in.(00000000-0000-4000-8000-000000000000)';
    const [ent, friends, flags] = await Promise.all([
      supa(`/rest/v1/membership_entitlements?member_id=${encodeURIComponent(inIds)}&select=id,member_id,entitlement_key,plan_key,provider,provider_subscription_id,provider_product_id,status,access_until,updated_at&order=access_until.desc`).then(x=>x.data),
      supa(`/rest/v1/membership_friends_eligibility?member_id=${encodeURIComponent(inIds)}&select=member_id,approved_at,revoked_at`).then(x=>x.data),
      supa(`/rest/v1/membership_admin_member_flags?member_id=${encodeURIComponent(inIds)}&select=member_id,is_test_account,updated_at`).then(x=>x.data)
    ]);
    const entBy = group(ent || [], 'member_id'); const friendBy = new Map((friends || []).map(x=>[x.member_id,x])); const flagsBy = new Map((flags || []).map(x=>[x.member_id,x]));
    return { members: limited.map(u => publicMember({ id:u.member_id,email:u.email,phone:u.phone,created_at:u.created_at,last_sign_in_at:u.last_sign_in_at,email_confirmed_at:u.email_confirmed_at,banned_until:u.banned_until,user_metadata:u.user_metadata }, entBy.get(u.member_id) || [], friendBy.get(u.member_id), flagsBy.get(u.member_id))), truncated: rows.length > limit };
  }
  function group(rows, key) { const out = new Map(); for (const row of rows) out.set(row[key], [...(out.get(row[key]) || []), row]); return out; }
  function publicMember(user, entitlements, friends, flags) {
    const meta = user.user_metadata || {};
    return { id:user.id, email:user.email || null, phone:user.phone || null, firstName:meta.first_name || meta.firstName || null, lastName:meta.last_name || meta.lastName || null,
      createdAt:user.created_at || null, lastSignInAt:user.last_sign_in_at || null, emailConfirmed:!!(user.email_confirmed_at || user.confirmed_at), suspended:!!(user.banned_until && Date.parse(user.banned_until) > now().getTime()),
      bannedUntil:user.banned_until || null, testAccount:flags?.is_test_account === true, friendsEligible:!!friends && !friends.revoked_at,
      entitlements:entitlements.map(e=>({ id:e.id, planKey:e.plan_key, provider:e.provider, status:statusOf(e.status), accessUntil:e.access_until, active:e.status==='active' && Date.parse(e.access_until)>now().getTime() })) };
  }
  async function memberDetail(id, actor) {
    const user = await fetchAdminUser(id);
    const [ent, friends, vip, invitations, customers, flags] = await Promise.all([
      supa(`/rest/v1/membership_entitlements?member_id=eq.${id}&select=id,member_id,entitlement_key,plan_key,provider,provider_subscription_id,provider_product_id,underlying_store,status,period_started_at,access_until,paid_through_until,cancel_at_period_end,verified_at,updated_at&order=access_until.desc`).then(x=>x.data),
      supa(`/rest/v1/membership_friends_eligibility?member_id=eq.${id}&select=member_id,approved_by,approved_at,revoked_at,revoked_by`).then(x=>x.data),
      supa(`/rest/v1/membership_vip_invitations?member_id=eq.${id}&select=id,invited_by,invited_at,accepted_at,expires_at,revoked_at,revoked_by&order=invited_at.desc&limit=25`).then(x=>x.data),
      supa('/rest/v1/rpc/membership_admin_invitation_data', { method:'POST', body:{ p_actor:actor, p_member_id:id, p_limit:25 } }).then(x=>x.data?.invitations || []),
      supa(`/rest/v1/membership_provider_customers?member_id=eq.${id}&provider=eq.stripe&select=provider_customer_id`).then(x=>x.data),
      supa(`/rest/v1/membership_admin_member_flags?member_id=eq.${id}&select=is_test_account,updated_at,updated_by`).then(x=>x.data)
    ]);
    const mapped = publicMember(user, ent || [], friends?.[0], flags?.[0]);
    const auditRows = await supa(`/rest/v1/membership_admin_panel_audit?subject=eq.${id}&select=id,actor,action,outcome,details,created_at,completed_at&order=created_at.desc&limit=100`).then(x=>x.data);
    const [priorAudit, stripePayments] = await Promise.all([
      supa(`/rest/v1/membership_admin_audit?subject=eq.${id}&select=id,actor,action,details,created_at&order=created_at.desc&limit=100`).then(x=>x.data).catch(()=>[]),
      loadPayments(customers?.[0]?.provider_customer_id)
    ]);
    return { member:mapped, entitlements:ent || [], friendsEligibility:friends?.[0] || null, vipInvitations:vip || [], acceptedInvitations:invitations || [], paymentHistory:stripePayments, paymentHistorySource:stripePayments === null ? 'unavailable' : 'stripe_test_invoices', audit:[...(auditRows||[]),...(priorAudit||[])].sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at)) };
  }
  async function loadPayments(customerId) {
    const key = env?.STRIPE_SECRET_KEY || '';
    if (!customerId || !key.startsWith('sk_test_')) return null;
    const r = await fetchImpl(`https://api.stripe.com/v1/invoices?customer=${encodeURIComponent(customerId)}&limit=20`, { headers:{ authorization:`Bearer ${key}` }, redirect:'error' });
    if (!r.ok) return null;
    const data = await r.json();
    return Array.isArray(data.data) ? data.data.map(x=>({ id:x.id, number:x.number || null, status:x.status || 'unknown', amountPaid:x.amount_paid, currency:x.currency, createdAt:x.created ? new Date(x.created*1000).toISOString() : null, periodStart:x.period_start ? new Date(x.period_start*1000).toISOString() : null, periodEnd:x.period_end ? new Date(x.period_end*1000).toISOString() : null })) : null;
  }
  async function reports(actor) {
    const count = async (table,column='id',filters='') => {
      const { response } = await supa(`/rest/v1/${table}?select=${column}${filters}&limit=1`, { headers:{ Prefer:'count=exact' } });
      const range = response.headers.get('content-range') || ''; const value = Number(range.split('/')[1]); return Number.isFinite(value) ? value : null;
    };
    const { data: testRows } = await supa('/rest/v1/membership_admin_member_flags?is_test_account=eq.true&select=member_id');
    const testIds = [...new Set((Array.isArray(testRows) ? testRows : []).map(row => row.member_id).filter(id => UUID.test(id)))];
    const excludedMembers = testIds.length ? `&member_id=not.in.(${testIds.join(',')})` : '';
    const timestamp=encodeURIComponent(now().toISOString());
    const [members,entitlements,activePaid,activeVip,friends,invitationData] = await Promise.all([
      supa('/rest/v1/rpc/membership_admin_member_count',{method:'POST',body:{p_actor:actor}}).then(x=>Number(x.data)).catch(()=>null),
      count('membership_entitlements','id',excludedMembers),
      count('membership_entitlements','id',`${excludedMembers}&provider=eq.revenuecat&entitlement_key=eq.soulanova_all_access&status=eq.active&access_until=gt.${timestamp}`),
      count('membership_entitlements','id',`${excludedMembers}&provider=eq.soulanova_vip&entitlement_key=eq.soulanova_all_access&status=eq.active&access_until=gt.${timestamp}`),
      count('membership_friends_eligibility','member_id',`${excludedMembers}&revoked_at=is.null`),
      supa('/rest/v1/rpc/membership_admin_invitation_data',{method:'POST',body:{p_actor:actor,p_member_id:null,p_limit:0}}).then(x=>x.data)
    ]);
    return { totalMembers:members,entitlements,activePaidEntitlements:activePaid,activeVipEntitlements:activeVip,friendsEligible:friends,invitations:invitationData?.totalCount ?? null,pendingInvitations:invitationData?.pendingCount ?? null,testAccounts:testIds.length,testAccountsExcludedFromBusinessMetrics:true,generatedAt:now().toISOString() };
  }
  const handle = async request => {
    if (!validConfig) return json(503,{error:{code:'ADMIN_PANEL_UNAVAILABLE'}});
    if (request.method === 'OPTIONS') return new Response(null,{status:204,headers:{...noStore,'access-control-allow-origin':allowedOrigin,'access-control-allow-headers':'authorization, apikey, content-type','access-control-allow-methods':'GET, POST, OPTIONS','vary':'Origin'}});
    const nativeClient = !request.headers.has('origin') && request.headers.get('x-soulanova-client') === 'native';
    if (!nativeClient && request.headers.get('origin') !== allowedOrigin) return json(403,{error:{code:'ORIGIN_REJECTED'}});
    if (!['GET','POST'].includes(request.method)) return json(405,{error:{code:'METHOD_NOT_ALLOWED'},allow:'GET, POST'});
    let session;
    try { session=await requireAdmin(request); } catch { return json(503,{error:{code:'ADMIN_CHECK_UNAVAILABLE'}}); }
    if (session.error) return session.error;
    const actor=session.actor.id;
    if (request.method==='GET') {
      try {
        const url=new URL(request.url); const view=url.searchParams.get('view') || 'members';
        if (view === 'access') return json(200, {version:1, role:'platform_admin'});
        if (live && !['directory','member'].includes(view)) return json(400,{error:{code:'INVALID_REQUEST'}});
        if (view === 'directory') {
          const q = safeText(url.searchParams.get('q'));
          const enrollment = url.searchParams.get('enrollment');
          const offset = Number(url.searchParams.get('offset') ?? '0');
          if ((enrollment !== null && !['vip','friends','monthly','annual','none'].includes(enrollment)) ||
              !Number.isSafeInteger(offset) || offset < 0 || offset > 2147483622) {
            return json(400, {error:{code:'INVALID_REQUEST'}});
          }
          const {data} = await supa('/rest/v1/rpc/membership_admin_directory', {
            method:'POST', body:{p_actor:actor,p_query:q,p_enrollment:enrollment,p_offset:offset}
          });
          return json(200,{version:1,members:data.slice(0,25),hasMore:data.length>25});
        }
        if (view==='members') {
          const q=safeText(url.searchParams.get('q') || ''); const limit=Math.max(1,Math.min(50,Number(url.searchParams.get('limit')||25)||25));
          if (q.length<2) return json(200,{version:1,members:[],message:'Enter at least two characters to search.'});
          return json(200,{version:1,...await memberList(q,limit,actor)});
        }
        if (view==='member') { const id=url.searchParams.get('id')||''; if(!UUID.test(id))return json(400,{error:{code:'INVALID_REQUEST'}}); return json(200,{version:1,...await memberDetail(id,actor)}); }
        if (view==='expiring') {
          const { data } = await supa('/rest/v1/rpc/membership_admin_members_expiring_soon', {method:'POST',body:{p_actor:actor}});
          if (!Array.isArray(data)) throw new Error('Expiry report unavailable');
          return json(200,{version:1,members:data,total:data[0]?.total_count ?? 0});
        }
        if (view==='reports') return json(200,{version:1,...await reports(actor)});
        if (view==='audit') { const [panelAudit, promotionAudit]=await Promise.all([supa('/rest/v1/membership_admin_panel_audit?select=id,actor,subject,action,outcome,details,created_at,completed_at&order=created_at.desc&limit=200').then(x=>x.data),supa('/rest/v1/membership_admin_audit?select=id,actor,subject,action,details,created_at&order=created_at.desc&limit=200').then(x=>x.data)]); const events=[...(panelAudit||[]),...(promotionAudit||[]).map(x=>({...x,outcome:'recorded'}))].sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at)).slice(0,300); return json(200,{version:1,events}); }
        if (view==='invitations') { const {data}=await supa('/rest/v1/rpc/membership_admin_invitation_data',{method:'POST',body:{p_actor:actor,p_member_id:null,p_limit:200}}); return json(200,{version:1,invitations:data?.invitations||[]}); }
        return json(400,{error:{code:'INVALID_REQUEST'}});
      } catch { return json(503,{error:{code:'ADMIN_DATA_UNAVAILABLE'}}); }
    }
    let body; try { const raw=await request.text(); if(raw.length>8192)return json(413,{error:{code:'INVALID_REQUEST'}}); body=JSON.parse(raw); } catch { return json(400,{error:{code:'INVALID_REQUEST'}}); }
    if (!body || !UUID.test(body.requestId||'') || !UUID.test(body.memberId||'') || typeof body.action!=='string') return json(400,{error:{code:'INVALID_REQUEST'}});
    const action=body.action; const memberId=body.memberId;
    if (live && !['friends_approve','friends_revoke'].includes(action)) return json(400,{error:{code:'INVALID_REQUEST'}});
    if (['vip_revoke','vip_extend'].includes(action) && !UUID.test(body.invitationId||'')) return json(400,{error:{code:'INVALID_REQUEST'}});
    if (memberId===actor && ['suspend','unsuspend'].includes(action)) return json(409,{error:{code:'SELF_SUSPENSION_FORBIDDEN'}});
    if (action === 'vip_extend') {
      if (!Number.isInteger(body.days) || body.days < 1 || body.days > 365) return json(400,{error:{code:'INVALID_REQUEST'}});
      try {
        const {data} = await supa('/rest/v1/rpc/membership_admin_extend_vip', {
          method:'POST',body:{p_actor:actor,p_member:memberId,p_invitation:body.invitationId,p_request:body.requestId,p_days:body.days},
        });
        if (data === 'ok') return json(200,{version:1,result:'ok',action,memberId});
        return json(data === 'not_found' ? 404 : 409,{error:{code:data === 'not_found' ? 'VIP_NOT_FOUND' : 'ACTION_REJECTED'}});
      } catch { return json(503,{error:{code:'ADMIN_ACTION_UNAVAILABLE'}}); }
    }
    if (action === 'delete_member' && (memberId === actor || body.confirmation !== 'DELETE')) {
      return json(409,{error:{code:'DELETE_CONFIRMATION_REQUIRED'}});
    }
    const details={};
    if (action==='mark_test_account' || action==='unmark_test_account') details.testAccount=action==='mark_test_account';
    if (action==='suspend') { if(!['24h','7d','30d'].includes(body.duration)||!['abuse','payment_risk','fraud_review','user_request','other'].includes(body.reasonCode))return json(400,{error:{code:'INVALID_REQUEST'}}); details.duration=body.duration; details.reasonCode=body.reasonCode; }
    const allowed=['mark_test_account','unmark_test_account','friends_approve','friends_revoke','vip_revoke','suspend','unsuspend','delete_member'];
    if(!allowed.includes(action))return json(400,{error:{code:'INVALID_REQUEST'}});
    try {
      const {data:prior}=await supa(`/rest/v1/membership_admin_panel_audit?actor=eq.${actor}&request_id=eq.${body.requestId}&select=subject,action,outcome&limit=2`);
      if (Array.isArray(prior) && prior.length) {
        if (prior.length!==1 || prior[0].subject!==memberId || prior[0].action!==action) return json(409,{error:{code:'ADMIN_REQUEST_CONFLICT'}});
        return prior[0].outcome==='succeeded' ? json(200,{version:1,result:'ok',action,memberId,alreadyCompleted:true}) : json(409,{error:{code:prior[0].outcome==='started'?'ADMIN_ACTION_IN_PROGRESS':'ADMIN_ACTION_ALREADY_ATTEMPTED'}});
      }
      const target=await fetchAdminUser(memberId);
      if(!target?.id || target.id!==memberId)return json(404,{error:{code:'MEMBER_NOT_FOUND'}});
      if(action==='suspend'||action==='delete_member') {
        const {data:admins}=await supa(`/rest/v1/membership_admin_roles?member_id=eq.${memberId}&role_key=eq.platform_admin&revoked_at=is.null&select=member_id`);
        if(admins?.length)return json(409,{error:{code:action==='delete_member'?'ADMIN_DELETE_FORBIDDEN':'ADMIN_SUSPENSION_REQUIRES_SEPARATE_REVIEW'}});
      }
      if(action==='delete_member') {
        const [ent, billing] = await Promise.all([
          supa(`/rest/v1/membership_entitlements?member_id=eq.${memberId}&access_until=gt.${encodeURIComponent(now().toISOString())}&status=in.(active,grace,billing_issue,canceled)&select=id&limit=1`),
          supa(`/rest/v1/membership_provider_customers?member_id=eq.${memberId}&select=provider&limit=1`),
        ]);
        if(ent.data?.length || billing.data?.length)return json(409,{error:{code:'RESOLVE_MEMBERSHIP_OR_BILLING_BEFORE_DELETE'}});
      }
      await audit(actor,memberId,body.requestId,action,'started',details);
      if(action==='delete_member') {
        await supa(`/auth/v1/admin/users/${memberId}`,{method:'DELETE',body:{should_soft_delete:true}});
      } else if(action==='friends_approve'||action==='friends_revoke'||action==='vip_revoke') {
        let invitationId=body.invitationId;
        const rpc=await supa('/rest/v1/rpc/manage_membership_promotion',{method:'POST',body:{p_action:action,p_actor:actor,p_member_id:memberId,p_invitation_id:invitationId||null,p_token_sha256:null}});
        const result=Array.isArray(rpc.data)?rpc.data[0]?.result:rpc.data?.result;
        if(result!=='ok') { await audit(actor,memberId,body.requestId,action,'rejected',{...details,result:result||'unknown'}); return json(result==='not_found'?404:result==='conflict'?409:403,{error:{code:result==='unauthorized'?'ADMIN_REQUIRED':result==='not_found'?'NOT_FOUND':'ACTION_REJECTED'}}); }
      } else if(action==='suspend'||action==='unsuspend') {
        const duration=action==='unsuspend'?'none':body.duration==='24h'?'24h':body.duration==='7d'?'168h':'720h';
        const r=await supa(`/auth/v1/admin/users/${memberId}`,{method:'PUT',body:{ban_duration:duration}});
        if(!r.data?.user && !r.data?.id) throw new Error('auth-admin');
      } else {
        const {data:existing}=await supa(`/rest/v1/membership_admin_member_flags?member_id=eq.${memberId}&select=member_id&limit=1`);
        if(existing?.length) await supa(`/rest/v1/membership_admin_member_flags?member_id=eq.${memberId}`,{method:'PATCH',body:{is_test_account:action==='mark_test_account',updated_by:actor,updated_at:now().toISOString()}});
        else await supa('/rest/v1/membership_admin_member_flags',{method:'POST',body:{member_id:memberId,is_test_account:action==='mark_test_account',updated_by:actor},headers:{Prefer:'return=minimal'}});
      }
      await audit(actor,memberId,body.requestId,action,'succeeded',details);
      return json(200,{version:1,result:'ok',action,memberId});
    } catch { try { await audit(actor,memberId,body.requestId,action,'failed',details); } catch { /* an audit start row remains */ } return json(503,{error:{code:'ADMIN_ACTION_UNAVAILABLE'}}); }
    };
  return async request => {
    const response = await handle(request);
    const headers = new Headers(response.headers);
    headers.set('access-control-allow-origin', allowedOrigin);
    headers.set('access-control-allow-headers', 'authorization, apikey, content-type');
    headers.set('access-control-allow-methods', 'GET, POST, OPTIONS');
    headers.set('vary', 'Origin');
    return new Response(response.body, { status: response.status, headers });
  };
}
