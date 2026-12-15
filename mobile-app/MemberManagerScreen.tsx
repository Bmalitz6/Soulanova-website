import React, {useCallback, useEffect, useRef, useState} from 'react';
import {Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View} from 'react-native';
import {newCourseRequestId} from './soulgolf/completeCourse/memberCourseDiscovery';
import {supabase, supabaseProjectUrl} from './supabase';

const developmentProject = 'https://rhkaerduobytsmezllpe.supabase.co';
const productionProject = 'https://dscbavbnlubfmfhudqwy.supabase.co';

export async function memberManagerRequest<T>(memberId: string, query: string, action?: object): Promise<T> {
  if (!supabase || (supabaseProjectUrl !== developmentProject && supabaseProjectUrl !== productionProject)) throw Error('Member Manager is unavailable.');
  const {data:{session}} = await supabase.auth.getSession();
  if (!session || session.user.id !== memberId || session.user.is_anonymous) throw Error('Sign in again to continue.');
  const response = await fetch(`${supabaseProjectUrl}/functions/v1/membership-admin-panel${query}`, {
    method: action ? 'POST' : 'GET',
    headers: {
      Authorization: `Bearer ${session.access_token}`,
      apikey: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '',
      'X-Soulanova-Client': 'native',
      ...(action ? {'Content-Type':'application/json'} : {}),
    },
    ...(action ? {body: JSON.stringify(action)} : {}),
  });
  if (response.status === 401 || response.status === 403) throw Error('An administrator account is required.');
  if (response.status === 409) throw Error('This action is unavailable. Check the member’s access and billing first.');
  if (!response.ok) throw Error('Member Manager could not complete the request.');
  return response.json() as Promise<T>;
}

type MemberRow = {
  member_id:string; name:string|null; email:string|null; phone:string|null;
  enrollments:string[]; access_until:string|null; is_test_account:boolean;
  builds:{platform:string; version:string; build:string; seenAt:string}[];
};

type VipInvitation = {id:string; accepted_at:string|null; revoked_at:string|null; expires_at:string|null};
const enrollmentLabels: Record<string,string> = {vip:'VIP', friends:'Friends', monthly:'Regular monthly', annual:'Regular yearly', none:'No active enrollment'};
const date = (value:string) => new Date(value).toLocaleDateString();

function describeBuilds(builds: MemberRow['builds']) {
  return builds.map(({platform,version,build,seenAt}) => {
    const platformName = platform === 'ios' ? 'iOS' : platform === 'android' ? 'Android' : platform;
    return `${platformName} ${version} (${build}) · ${date(seenAt)}`;
  }).join(' / ') || 'Build unreported';
}

export default function MemberManagerScreen({memberId}:{memberId:string}) {
  const [search,setSearch] = useState('');
  const [query,setQuery] = useState('');
  const [filter,setFilter] = useState('');
  const [offset,setOffset] = useState(0);
  const [rows,setRows] = useState<MemberRow[]>([]);
  const [more,setMore] = useState(false);
  const [selected,setSelected] = useState<MemberRow|null>(null);
  const [invitations,setInvitations] = useState<VipInvitation[]>([]);
  const [friendsApproved,setFriendsApproved] = useState<boolean|null>(null);
  const [error,setError] = useState('');
  const [loading,setLoading] = useState(false);
  const [saving,setSaving] = useState(false);
  const pageRequest = useRef(0);
  const profileRequest = useRef(0);

  const load = useCallback(async () => {
    const request = ++pageRequest.current;
    setLoading(true); setError(''); setRows([]);
    const params = new URLSearchParams({view:'directory',q:query,offset:String(offset)});
    if (filter) params.set('enrollment',filter);
    try {
      const result = await memberManagerRequest<{members:MemberRow[];hasMore:boolean}>(memberId,`?${params}`);
      if (request === pageRequest.current) {setRows(result.members);setMore(result.hasMore);}
    } catch (e) {
      if (request === pageRequest.current) setError((e as Error).message);
    } finally {
      if (request === pageRequest.current) setLoading(false);
    }
  },[memberId,query,filter,offset]);
  const invalidateRequests = useCallback(() => {
    pageRequest.current++;
    profileRequest.current++;
  },[]);
  useEffect(() => {
    let live = true;
    void Promise.resolve().then(() => {if (live) return load();});
    return () => {live = false;invalidateRequests();};
  },[load,invalidateRequests]);

  async function open(row:MemberRow) {
    const request = ++profileRequest.current;
    setSelected(row);setInvitations([]);setFriendsApproved(null);setError('');
    try {
      const result = await memberManagerRequest<{vipInvitations:VipInvitation[]; member:{friendsEligible:boolean}}>(memberId,`?view=member&id=${encodeURIComponent(row.member_id)}`);
      if (request === profileRequest.current) {
        setInvitations(result.vipInvitations);
        setFriendsApproved(result.member.friendsEligible === true);
      }
    } catch (e) {
      if (request === profileRequest.current) setError((e as Error).message);
    }
  }
  async function manage(action:object) {
    if (!selected || saving) return;
    setSaving(true);setError('');
    try {
      await memberManagerRequest(memberId,'',{...action,memberId:selected.member_id,requestId:newCourseRequestId()});
      setSelected(null);setInvitations([]);
      await load();
    } catch(e) {setError((e as Error).message);}
    finally {setSaving(false);}
  }

  return <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
    <Text accessibilityRole="header" style={styles.heading}>Member Manager</Text>
    {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    {selected ? <>
      <Pressable accessibilityRole="button" onPress={()=>{profileRequest.current++;setSelected(null);setError('');}}><Text style={styles.link}>‹ All members</Text></Pressable>
      <Text accessibilityRole="header" style={styles.title}>{selected.name || selected.email || 'Member'}</Text>
      <Text>Email · {selected.email || 'No email on file'}</Text>
      <Text>Phone · {selected.phone || 'No number on file'}</Text>
      <Text>Membership · {selected.enrollments.map(key=>enrollmentLabels[key]).filter(Boolean).join(' · ') || 'No active enrollment'}</Text>
      <Text>Last reported app builds · {describeBuilds(selected.builds)}</Text>
      {selected.access_until ? <Text>Access through {date(selected.access_until)}</Text> : null}
      {friendsApproved !== null ? <>
        <Text>{friendsApproved ? 'Friends & Family approved' : 'Friends & Family approval required'}</Text>
        <Pressable accessibilityRole="button" disabled={saving} onPress={()=>
          Alert.alert(friendsApproved ? 'Remove Friends & Family approval?' : 'Approve Friends & Family?',
            selected.email || selected.name || 'Selected member', [
              {text:'Cancel',style:'cancel'},
              {text:friendsApproved ? 'Remove approval' : 'Approve 30% discount',onPress:()=>void manage({action:friendsApproved?'friends_revoke':'friends_approve'})},
            ])
        }><Text style={styles.link}>{friendsApproved ? 'Remove approval' : 'Approve 30% discount'}</Text></Pressable>
      </> : null}
      {supabaseProjectUrl === developmentProject && invitations.filter(item=>item.accepted_at&&!item.revoked_at).map(item=>
        <Pressable key={item.id} accessibilityRole="button" disabled={saving} onPress={()=>
          Alert.prompt('Extend VIP access','Enter the number of days to add (1–365).',[
            {text:'Cancel',style:'cancel'},
            {text:'Extend',onPress:value=>{
              const days=Number(value);
              if(!Number.isInteger(days)||days<1||days>365){setError('Enter a whole number from 1 to 365.');return;}
              void manage({action:'vip_extend',invitationId:item.id,days});
            }},
          ],'plain-text','30','number-pad')}>
          <Text style={styles.link}>Extend VIP{item.expires_at?` · ${date(item.expires_at)}`:''}</Text>
        </Pressable>)}
      {supabaseProjectUrl === developmentProject && selected.member_id !== memberId ? <Pressable accessibilityRole="button" disabled={saving} onPress={()=>
        Alert.prompt('Delete member',`Type DELETE to remove the sign-in for ${selected.email || selected.name || 'this member'}.`,[
          {text:'Cancel',style:'cancel'},
          {text:'Delete',style:'destructive',onPress:value=>{
            if(value==='DELETE')void manage({action:'delete_member',confirmation:value});
          }},
        ])}><Text style={[styles.link,styles.error]}>Delete member</Text></Pressable> : null}
    </> : <>
      <TextInput accessibilityLabel="Search members" placeholder="Name, email, or phone" value={search} onChangeText={setSearch}
        autoCapitalize="none" maxLength={120} returnKeyType="search" style={styles.input}
        onSubmitEditing={()=>{setOffset(0);if(query===search.trim()&&offset===0)void load();else setQuery(search.trim());}}/>
      <View style={styles.filters}>
        {Object.entries({'':'All',...enrollmentLabels}).map(([value,label])=>
          <Pressable key={value} accessibilityRole="button" accessibilityState={{selected:filter===value}} onPress={()=>{setOffset(0);setFilter(value);}}>
            <Text style={[styles.link,filter===value&&styles.active]}>{label}</Text>
          </Pressable>)}
      </View>
      {loading ? <Text>Loading members…</Text> : !rows.length && !error ? <Text>No matching members.</Text> : null}
      {rows.map(row=><Pressable key={row.member_id} accessibilityRole="button" style={styles.card} onPress={()=>void open(row)}>
        <Text style={styles.title}>{row.name||row.email||'Member'}{row.is_test_account?' · Test':''}</Text>
        {row.email ? <Text>{row.email}</Text> : null}
        {row.phone ? <Text>{row.phone}</Text> : null}
        <Text>{row.enrollments.map(key=>enrollmentLabels[key]).filter(Boolean).join(' · ')||'No active enrollment'}</Text>
        <Text>{describeBuilds(row.builds)}</Text>
      </Pressable>)}
      <View style={styles.filters}>
        {offset>0&&!loading?<Pressable accessibilityRole="button" onPress={()=>setOffset(Math.max(0,offset-25))}><Text style={styles.link}>Previous</Text></Pressable>:null}
        {more&&!loading?<Pressable accessibilityRole="button" onPress={()=>setOffset(offset+25)}><Text style={styles.link}>Next</Text></Pressable>:null}
      </View>
    </>}
  </ScrollView>;
}

const styles = StyleSheet.create({
  content:{padding:18,gap:12,paddingBottom:36},
  heading:{fontSize:28,fontWeight:'700',color:'#16333b'},
  title:{fontSize:17,fontWeight:'700',color:'#16333b'},
  input:{backgroundColor:'#fff',borderWidth:1,borderColor:'#a6beb6',borderRadius:10,padding:12,minHeight:48},
  filters:{flexDirection:'row',flexWrap:'wrap',gap:8},
  card:{backgroundColor:'#fff',borderRadius:12,borderWidth:1,borderColor:'#d8e2dc',padding:13,gap:4},
  link:{color:'#09675e',fontWeight:'600',minHeight:44,padding:10},
  active:{backgroundColor:'#dcece5',borderRadius:8},
  error:{color:'#9c2828'},
});
