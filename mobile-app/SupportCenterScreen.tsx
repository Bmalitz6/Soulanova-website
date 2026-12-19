import React,{useEffect,useRef,useState} from 'react';
import type {Session} from '@supabase/supabase-js';
import {ActivityIndicator,Image,KeyboardAvoidingView,Linking,Platform,Pressable,ScrollView,StyleSheet,Text,TextInput,View} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import * as Application from 'expo-application';
import {supabase} from './supabase';
import {colors,typography} from './design/tokens';
import {initialSupportCategory,newSupportRequestId,supportCategories,supportCategoryLabel,supportImage,supportRequest,supportStatusLabel,type SupportCategory,type SupportAttachment,type SupportDetail,type SupportTicket} from './supportClient';

const website='https://www.soulanova.com/contact';
type PickedScreenshot=SupportAttachment&{uri:string};
type Props={programName?:string;onClose?:()=>void};

function Action({title,onPress,disabled=false,secondary=false}:{title:string;onPress:()=>void;disabled?:boolean;secondary?:boolean}){
 return <Pressable accessibilityRole="button" accessibilityState={{disabled}} disabled={disabled} onPress={onPress} style={[styles.action,secondary&&styles.secondary,disabled&&styles.disabled]}><Text style={[styles.actionText,secondary&&styles.secondaryText]}>{title}</Text></Pressable>;
}
function Status({status}:{status:SupportTicket['status']}){return <View style={[styles.status,status==='resolved'&&styles.resolved,status==='in_progress'&&styles.inProgress]}><Text style={styles.statusText}>{supportStatusLabel(status)}</Text></View>;}
function displayDate(value:string){const date=new Date(value);return Number.isFinite(date.getTime())?date.toLocaleDateString():'';}
function account(session:Session|null){return session&&!session.user.is_anonymous?session.user:null;}

export default function SupportCenterScreen({programName='Soulanova',onClose}:Props){
 const [session,setSession]=useState<Session|null>(null),[ready,setReady]=useState(!supabase);
 useEffect(()=>{
  if(!supabase)return;
  let live=true,receivedAuthEvent=false;const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,next)=>{receivedAuthEvent=true;if(live){setSession(next);setReady(true);}});
  void supabase.auth.getSession().then(({data})=>{if(live&&!receivedAuthEvent){setSession(data.session);setReady(true);}}).catch(()=>{if(live&&!receivedAuthEvent)setReady(true);});
  return()=>{live=false;subscription.unsubscribe();};
 },[]);
 const user=account(session);
 return <View style={styles.root}>
  {onClose&&<View style={styles.top}><Text style={styles.topTitle}>Help &amp; Support</Text><Pressable accessibilityRole="button" accessibilityLabel="Close Help and Support" onPress={onClose} style={styles.close}><Ionicons name="close" size={24} color={colors.forest}/></Pressable></View>}
  {ready?<SupportContent key={user?.id??'guest'} memberId={user?.id??null} memberEmail={user?.email??null} programName={programName}/>:<ActivityIndicator color={colors.teal} style={styles.loading}/>}
 </View>;
}

function SupportContent({memberId,memberEmail,programName}:{memberId:string|null;memberEmail:string|null;programName:string}){
 const [section,setSection]=useState<'form'|'requests'>('form');
 const [email,setEmail]=useState(''),[category,setCategory]=useState<SupportCategory>(initialSupportCategory(programName));
 const [subject,setSubject]=useState(''),[description,setDescription]=useState(''),[images,setImages]=useState<PickedScreenshot[]>([]);
 const [ticket,setTicket]=useState<SupportTicket|null>(null),[tickets,setTickets]=useState<SupportTicket[]>([]),[hasMore,setHasMore]=useState(false);
 const [detail,setDetail]=useState<SupportDetail|null>(null),[reply,setReply]=useState(''),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
 const live=useRef(true),requestId=useRef(newSupportRequestId()),replyId=useRef(newSupportRequestId());
 const picker=useRef(false),requestInFlight=useRef(false);
 useEffect(()=>{live.current=true;return()=>{live.current=false;};},[]);
 const changed=()=>{requestId.current=newSupportRequestId();setTicket(null);setNotice('');};
 async function pick(){
  if(picker.current||requestInFlight.current||images.length>=3)return;
  picker.current=true;setNotice('');
  try{
   const permission=await ImagePicker.requestMediaLibraryPermissionsAsync();
   if(!permission.granted){setNotice('Enable photo access in Settings or attach a screenshot using the website.');return;}
   const result=await ImagePicker.launchImageLibraryAsync({mediaTypes:['images'],allowsEditing:false,quality:0.55,base64:true});
   if(!live.current||result.canceled)return;
   const item=result.assets[0],attachment=supportImage(item?.base64);
   if(!attachment||!item?.uri){setNotice('This screenshot is too large or its format is unavailable. Choose a smaller image or use the website support form.');return;}
   changed();setImages(current=>[...current,{...attachment,uri:item.uri}].slice(0,3));
  }catch{if(live.current)setNotice('The screenshot could not be opened. Try again or use the website.');}
  finally{picker.current=false;}
 }
 async function submit(){
  if(requestInFlight.current)return;
  if((!memberId&&!email.trim())||!subject.trim()||description.trim().length<10){setNotice('Enter your email if needed, a subject, and a description of at least 10 characters.');return;}
  requestInFlight.current=true;setBusy(true);setNotice('');
  try{
   const result=await supportRequest<{ticket:SupportTicket}>('submit',memberId,{}, {id:requestId.current,email:memberEmail??email.trim(),category,subject:subject.trim(),description:description.trim(),source:Platform.OS==='ios'?'ios':Platform.OS==='android'?'android':'website',appVersion:Application.nativeApplicationVersion,appBuild:Application.nativeBuildVersion,attachments:images.map(({mime,data})=>({mime,data}))});
   if(!live.current)return;
   setTicket(result.ticket);setImages([]);setSubject('');setDescription('');requestId.current=newSupportRequestId();
  }catch(error){if(live.current)setNotice(error instanceof Error?error.message:'The request could not be submitted. Try again.');}
  finally{requestInFlight.current=false;if(live.current)setBusy(false);}
 }
 async function loadRequests(more=false){
  if(!memberId||requestInFlight.current)return;
  requestInFlight.current=true;setBusy(true);setNotice('');
  try{const result=await supportRequest<{tickets:SupportTicket[];hasMore:boolean}>('list',memberId,{offset:String(more?tickets.length:0)});if(!live.current)return;setTickets(more?[...tickets,...result.tickets.filter(row=>!tickets.some(old=>old.id===row.id))]:result.tickets);setHasMore(result.hasMore);setSection('requests');}
  catch(error){if(live.current)setNotice(error instanceof Error?error.message:'Your requests could not be loaded.');}
  finally{requestInFlight.current=false;if(live.current)setBusy(false);}
 }
 async function openTicket(id:string){
  if(!memberId||requestInFlight.current)return;
  requestInFlight.current=true;setBusy(true);setNotice('');
  try{const result=await supportRequest<{ticket:SupportDetail}>('detail',memberId,{id});if(live.current){setDetail(result.ticket);setReply('');replyId.current=newSupportRequestId();}}
  catch(error){if(live.current)setNotice(error instanceof Error?error.message:'The request could not be opened.');}
  finally{requestInFlight.current=false;if(live.current)setBusy(false);}
 }
 async function sendReply(){
  if(!memberId||!detail||!reply.trim()||requestInFlight.current)return;
  requestInFlight.current=true;setBusy(true);setNotice('');
  try{const result=await supportRequest<{ticket:SupportDetail}>('reply',memberId,{}, {id:detail.id,messageId:replyId.current,body:reply.trim()});if(live.current){setDetail(result.ticket);setReply('');replyId.current=newSupportRequestId();}}
  catch(error){if(live.current)setNotice(error instanceof Error?error.message:'The reply could not be sent.');}
  finally{requestInFlight.current=false;if(live.current)setBusy(false);}
 }
 const openWebsite=()=>void Linking.openURL(website).catch(()=>setNotice('Visit soulanova.com/contact to get help.'));

 return <KeyboardAvoidingView style={styles.root} behavior={Platform.OS==='ios'?'padding':undefined}>
  <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
   <Text style={styles.title}>Help &amp; Support</Text><Text style={styles.muted}>Get help with your membership, programs, golf or devices.</Text>
   {memberId&&<View style={styles.tabs}><Action title="New request" secondary={section!=='form'} disabled={busy} onPress={()=>{setSection('form');setDetail(null);setNotice('');}}/><Action title="My requests" secondary={section!=='requests'} disabled={busy} onPress={()=>{setDetail(null);void loadRequests();}}/></View>}
   {section==='form'?<View style={styles.card}>
    {ticket?<View style={styles.confirmation}><Ionicons name="checkmark-circle-outline" size={30} color={colors.teal}/><Text style={styles.heading}>Request received</Text><Text selectable style={styles.reference}>{ticket.reference}</Text><Text style={styles.muted}>Our Support team has received your request. Save this reference for any email follow-up.</Text><Action title="Submit another request" secondary onPress={()=>setTicket(null)}/></View>:<>
     <Text style={styles.heading}>Report a problem</Text>
     {memberEmail?<Text style={styles.muted}>Submitting as {memberEmail}</Text>:<><Text style={styles.label}>Email address</Text><TextInput style={styles.input} accessibilityLabel="Support email address" keyboardType="email-address" autoCapitalize="none" autoComplete="email" value={email} onChangeText={value=>{setEmail(value);changed();}} editable={!busy}/></>}
     <Text style={styles.label}>Category</Text><View style={styles.categoryGrid}>{supportCategories.map(([id,label])=><Pressable key={id} accessibilityRole="button" accessibilityState={{selected:id===category}} disabled={busy} onPress={()=>{setCategory(id);changed();}} style={[styles.category,id===category&&styles.categorySelected]}><Text style={[styles.categoryText,id===category&&styles.categoryTextSelected]}>{label}</Text></Pressable>)}</View>
     <Text style={styles.label}>Subject</Text><TextInput style={styles.input} accessibilityLabel="Support subject" placeholder="A short summary" value={subject} maxLength={120} editable={!busy} onChangeText={value=>{setSubject(value);changed();}}/>
     <Text style={styles.label}>What happened?</Text><TextInput style={[styles.input,styles.multiline]} accessibilityLabel="Support problem description" placeholder="Tell us what went wrong." value={description} maxLength={4000} multiline editable={!busy} textAlignVertical="top" onChangeText={value=>{setDescription(value);changed();}}/>
     <Text style={styles.label}>Screenshots (optional)</Text><View style={styles.screenshots}>{images.map((image,index)=><View key={image.uri+'-'+index} style={styles.screenshot}><Image source={{uri:image.uri}} style={styles.thumbnail} accessibilityLabel={`Screenshot ${index+1}`}/><Pressable accessibilityRole="button" accessibilityLabel={`Remove screenshot ${index+1}`} disabled={busy} onPress={()=>{setImages(current=>current.filter((_,i)=>i!==index));changed();}} style={styles.remove}><Ionicons name="close-circle" size={24} color={colors.forest}/></Pressable></View>)}</View>
     {images.length<3&&<Action title="Add screenshot" secondary disabled={busy} onPress={()=>void pick()}/>}
     <Text style={styles.muted}>Avoid including passwords, payment details or private health information.</Text><Action title="Submit support request" disabled={busy} onPress={()=>void submit()}/>
    </>}
   </View>:detail?<View style={styles.card}>
     <Action title="Back to my requests" secondary disabled={busy} onPress={()=>{setDetail(null);void loadRequests();}}/><View style={styles.detailHeader}><Text style={styles.reference}>{detail.reference}</Text><Status status={detail.status}/></View><Text style={styles.heading}>{detail.subject}</Text><Text style={styles.muted}>{supportCategoryLabel(detail.category)} · {displayDate(detail.createdAt)}</Text>
     <Text selectable style={styles.description}>{detail.description}</Text>{!!detail.attachmentCount&&<Text style={styles.muted}>{detail.attachmentCount} screenshot{detail.attachmentCount===1?'':'s'} attached. View screenshots on the website.</Text>}
     <Text style={styles.heading}>Conversation</Text>{detail.messages.length?detail.messages.map(message=><View key={message.id} style={[styles.message,message.author==='support'&&styles.supportMessage]}><Text style={styles.label}>{message.author==='support'?'Soulanova Support':'You'} · {displayDate(message.createdAt)}</Text><Text selectable style={styles.body}>{message.body}</Text></View>):<Text style={styles.muted}>There are no replies yet.</Text>}
     <Text style={styles.label}>Reply</Text><TextInput style={[styles.input,styles.multiline]} value={reply} maxLength={4000} multiline textAlignVertical="top" editable={!busy} accessibilityLabel="Support reply" onChangeText={value=>{setReply(value);replyId.current=newSupportRequestId();}}/><Action title="Send reply" disabled={busy||!reply.trim()} onPress={()=>void sendReply()}/>
   </View>:<View style={styles.card}><View style={styles.detailHeader}><Text style={styles.heading}>My requests</Text><Pressable accessibilityRole="button" accessibilityLabel="Refresh support requests" disabled={busy} onPress={()=>void loadRequests()}><Ionicons name="refresh-outline" size={24} color={colors.teal}/></Pressable></View>
     {tickets.length?tickets.map(row=><Pressable key={row.id} accessibilityRole="button" disabled={busy} onPress={()=>void openTicket(row.id)} style={styles.ticket}><View style={styles.detailHeader}><Text style={styles.reference}>{row.reference}</Text><Status status={row.status}/></View><Text style={styles.label}>{row.subject}</Text><Text style={styles.muted}>{supportCategoryLabel(row.category)} · {displayDate(row.updatedAt)}</Text></Pressable>):<Text style={styles.muted}>You have no support requests.</Text>}
     {hasMore&&<Action title="Load more" secondary disabled={busy} onPress={()=>void loadRequests(true)}/>}
   </View>}
   {busy&&<ActivityIndicator color={colors.teal}/>}{!!notice&&<Text accessibilityRole="alert" style={styles.error}>{notice}</Text>}
   <Pressable accessibilityRole="link" onPress={openWebsite} style={styles.webLink}><Text style={styles.webText}>Open website support form ↗</Text></Pressable>
   <Pressable accessibilityRole="link" onPress={()=>void Linking.openURL('mailto:support@soulanova.com?subject=Soulanova%20Support').catch(()=>setNotice('Email support@soulanova.com.'))} style={styles.webLink}><Text style={styles.webText}>Email support@soulanova.com</Text></Pressable>
  </ScrollView>
 </KeyboardAvoidingView>;
}

const styles=StyleSheet.create({
 root:{flex:1,backgroundColor:colors.canvas},content:{padding:16,paddingBottom:36,gap:12},loading:{padding:30},top:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',paddingHorizontal:16,minHeight:50},topTitle:{...typography.section,color:colors.forest},close:{padding:10},
 title:{fontSize:29,fontWeight:'700',color:colors.forest},heading:{...typography.section,color:colors.forest},label:{...typography.action,color:colors.ink},muted:{...typography.body,color:colors.muted},body:{...typography.body,color:colors.ink},
 card:{padding:15,borderRadius:17,borderWidth:1,borderColor:colors.line,backgroundColor:colors.surface,gap:13},tabs:{flexDirection:'row',gap:8,flexWrap:'wrap'},action:{backgroundColor:colors.forest,paddingVertical:13,paddingHorizontal:16,borderRadius:11,minHeight:46,alignItems:'center',justifyContent:'center'},actionText:{...typography.action,color:colors.onDark},secondary:{backgroundColor:colors.surface,borderWidth:1,borderColor:colors.controlBorder},secondaryText:{color:colors.forest},disabled:{opacity:0.5},
 input:{backgroundColor:colors.surface,borderColor:colors.controlBorder,borderWidth:1,borderRadius:10,padding:12,minHeight:48,fontSize:16,color:colors.ink},multiline:{minHeight:110},categoryGrid:{flexDirection:'row',flexWrap:'wrap',gap:7},category:{borderWidth:1,borderColor:colors.controlBorder,borderRadius:11,paddingVertical:10,paddingHorizontal:11,minHeight:44,justifyContent:'center'},categorySelected:{backgroundColor:colors.forest,borderColor:colors.forest},categoryText:{...typography.caption,fontWeight:'600',color:colors.forest},categoryTextSelected:{color:'white'},
 screenshots:{flexDirection:'row',flexWrap:'wrap',gap:10},screenshot:{width:82,height:100},thumbnail:{width:82,height:100,borderRadius:8,borderWidth:1,borderColor:colors.line,resizeMode:'contain'},remove:{position:'absolute',right:-5,top:-5,backgroundColor:'#fff',borderRadius:12},
 confirmation:{padding:5,gap:12,alignItems:'flex-start'},reference:{...typography.action,color:colors.teal,fontVariant:['tabular-nums']},error:{...typography.body,color:colors.error},detailHeader:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8,flexWrap:'wrap'},status:{backgroundColor:'#efe1ba',borderRadius:14,paddingHorizontal:9,paddingVertical:4},resolved:{backgroundColor:'#dcece0'},inProgress:{backgroundColor:'#dce9ed'},statusText:{fontSize:12,fontWeight:'600',color:colors.forest},ticket:{backgroundColor:colors.canvas,borderRadius:11,padding:12,gap:5,borderWidth:1,borderColor:colors.line},description:{...typography.body,color:colors.ink,backgroundColor:colors.canvas,borderRadius:10,padding:12},message:{gap:4,padding:11,borderRadius:11,borderWidth:1,borderColor:colors.line},supportMessage:{backgroundColor:colors.mist},webLink:{minHeight:44,justifyContent:'center'},webText:{...typography.action,color:colors.teal,textAlign:'center'}
});
