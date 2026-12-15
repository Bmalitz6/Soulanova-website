(() => {
  const $ = id => document.getElementById(id);
  const config = window.SOULANOVA_SUPABASE;
  const production = 'https://dscbavbnlubfmfhudqwy.supabase.co';
  if (!window.supabase || config?.url !== production || !config.publishableKey) {
    $('status').textContent = 'Production sign-in is temporarily unavailable.';
    return;
  }

  const client = window.supabase.createClient(config.url, config.publishableKey);
  const messages = {
    ADMIN_REQUIRED: 'This page requires a Production administrator account.',
    AUTH_REQUIRED: 'Please sign in to Member Manager.',
    INVALID_SESSION: 'Your sign-in has expired. Sign in again to continue.',
  };
  const memberships = {vip:'VIP All Access',monthly:'Monthly All Access',annual:'Annual All Access'};
  const liveStatuses = new Set(['active','grace','billing_issue','canceled']);
  let sessionId;
  let offset = 0;
  let directoryVersion = 0;

  async function request(params = {}, body) {
    const {data:{session}} = await client.auth.getSession();
    if (!session || (sessionId && session.user.id !== sessionId)) throw Error(messages.AUTH_REQUIRED);
    const route = new URL('/functions/v1/membership-admin-panel', production);
    route.search = new URLSearchParams(params).toString();
    const headers = { Authorization:`Bearer ${session.access_token}`, apikey:config.publishableKey };
    if (body) headers['Content-Type'] = 'application/json';
    const response = await fetch(route, { method:body?'POST':'GET', headers, ...(body?{body:JSON.stringify(body)}:{}) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw Error(messages[data.error?.code] || 'Member Manager could not complete the request.');
    return data;
  }

  function label(value, fallback = 'Not provided') { return value || fallback; }
  function displayTime(value) {
    return Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString() : 'Not available';
  }
  function membershipLabel(plans) {
    return [...new Set((plans || []).map(plan => memberships[plan]).filter(Boolean))].join(' · ') || 'No active membership';
  }
  function text(tag, value, parent) {
    const node = document.createElement(tag);
    node.textContent = value;
    parent.appendChild(node);
    return node;
  }
  function button(value, fn, parent) {
    const node = text('button',value,parent);
    node.type = 'button';
    node.addEventListener('click',fn);
    return node;
  }

  function renderMember(row) {
    const card = document.createElement('details');
    card.className = 'member';
    const summary = text('summary','',card);
    text('strong',label(row.name,row.email || 'Member'),summary);
    text('small',[row.email, membershipLabel(row.enrollments), row.is_test_account ? 'Test account' : null].filter(Boolean).join(' · '),summary);
    const body = text('div','',card);
    body.className = 'member-body';
    const fields = text('dl','',body);
    const add = (key,value) => { text('dt',key,fields); return text('dd',value,fields); };
    add('Name',label(row.name));
    add('Email',label(row.email));
    add('Phone',label(row.phone,'No number on file'));
    const membership = add('Membership',membershipLabel(row.enrollments));
    add('App builds',row.builds?.length
      ? row.builds.map(b=>`${b.platform==='ios'?'iOS':b.platform==='android'?'Android':b.platform} ${b.version} (${b.build}) · ${displayTime(b.seenAt)}`).join(' / ')
      : 'No build reported');
    add('Access through',row.access_until?displayTime(row.access_until):'No active access');
    const feedback = text('p','',body);
    feedback.setAttribute('role','status');
    const actions = text('div','',body);
    actions.className = 'actions';

    card.addEventListener('toggle',async()=>{
      if (!card.open || card.dataset.loaded === 'true' || card.dataset.loading === 'true') return;
      card.dataset.loading = 'true';
      feedback.textContent = 'Loading account details…';
      try {
        const detail = await request({view:'member',id:row.member_id});
        const member = detail.member;
        if (!card.isConnected) return;
        const plans = (detail.entitlements||[]).filter(item=>liveStatuses.has(item.status)&&Date.parse(item.access_until)>Date.now())
          .map(item=>({soulanova_monthly:'monthly',soulanova_annual:'annual',soulanova_vip:'vip'})[item.plan_key]);
        membership.textContent = membershipLabel(plans);
        add('Email verified', member.emailConfirmed ? 'Yes' : 'Pending');
        add('Joined',displayTime(member.createdAt));
        add('Last sign-in',displayTime(member.lastSignInAt));
        const approval = add('Friends & Family',member.friendsEligible?'30% discount approved':'No approval');
        const approve = button(member.friendsEligible?'Remove discount approval':'Approve 30% discount',async()=>{
          approve.disabled=true;
          feedback.textContent='';
          try {
            const enabled=!member.friendsEligible;
            await request({}, {action:enabled?'friends_approve':'friends_revoke',memberId:row.member_id,requestId:crypto.randomUUID()});
            member.friendsEligible=enabled;
            approval.textContent=enabled?'30% discount approved':'No approval';
            approve.textContent=enabled?'Remove discount approval':'Approve 30% discount';
            feedback.textContent=enabled?'Discount approved.':'Discount approval removed.';
          }catch(error){feedback.textContent=error.message;}
          finally {approve.disabled=false;}
        },actions);
        card.dataset.loaded='true';
        feedback.textContent='';
      }catch(error){feedback.textContent=error.message;}
      finally{card.dataset.loading='false';}
    });
    return card;
  }

  async function load() {
    const version = ++directoryVersion;
    const query = $('search').elements.query.value.trim();
    const enrollment = $('search').elements.enrollment.value;
    $('status').textContent='Loading members…';
    $('members').replaceChildren();
    $('previous').hidden=true; $('next').hidden=true;
    try {
      const params = {view:'directory',q:query,offset:String(offset)};
      if(enrollment)params.enrollment=enrollment;
      const result = await request(params);
      if(version!==directoryVersion)return;
      $('members').replaceChildren(...result.members.map(renderMember));
      $('previous').hidden=offset===0;
      $('next').hidden=!result.hasMore;
      $('status').textContent=result.members.length?'Select a member for details.':'No matching members.';
    } catch(error) { if(version===directoryVersion)$('status').textContent=error.message; }
  }

  async function authorize(session) {
    sessionId=session?.user.id;
    $('directory').hidden=true;
    $('members').replaceChildren();
    $('login').hidden=Boolean(session);
    $('sign-out').hidden=!session;
    if(!session){ $('status').textContent='Sign in with your Soulanova administrator account.';return; }
    try { await request({view:'access'}); $('directory').hidden=false; offset=0; await load(); }
    catch(error){$('status').textContent=error.message;}
  }

  $('login').addEventListener('submit',async event=>{
    event.preventDefault();
    const form=event.currentTarget;
    const submit=form.querySelector('button');
    submit.disabled=true;
    $('status').textContent='Signing in…';
    const {data,error}=await client.auth.signInWithPassword({email:form.elements.email.value.trim(),password:form.elements.password.value});
    form.elements.password.value='';
    if(error){ $('status').textContent='Sign-in failed. Check your email and password.'; }
    else await authorize(data.session);
    submit.disabled=false;
  });
  $('sign-out').addEventListener('click',async()=>{
    ++directoryVersion;
    $('directory').hidden=true; $('members').replaceChildren();
    await client.auth.signOut();
    await authorize(null);
  });
  $('search').addEventListener('submit',event=>{event.preventDefault();offset=0;void load();});
  $('previous').addEventListener('click',()=>{offset=Math.max(0,offset-25);void load();});
  $('next').addEventListener('click',()=>{offset+=25;void load();});
  void client.auth.getSession().then(({data})=>authorize(data.session)).catch(()=>{$('status').textContent='Sign-in is temporarily unavailable.';});
})();
