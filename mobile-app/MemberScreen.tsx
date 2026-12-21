import { premiumStyles } from './design/styles';
import React, {useRef, useState} from 'react';
import {Alert, Keyboard, KeyboardAvoidingView, Linking, NativeModules, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import * as Application from 'expo-application';
import {supabase} from './supabase';
import AppleMembershipPanel from './AppleMembershipPanel';
import {appleMembershipEnabled} from './appleMembership';
import {newSupportRequestId, supportRequest, type SupportTicket} from './supportClient';

type AuthMode = 'signin'|'signup'|'reset';
type Props = {onBack:()=>void;emailSignedIn:string|null;memberId?:string|null;onOpenNotifications?:()=>void;onOpenSupport?:()=>void;
 onMembershipChanged?:()=>void;onOpenPrograms?:()=>void};

export default function MemberScreen({onBack, emailSignedIn, memberId, onOpenNotifications,onOpenSupport,onMembershipChanged,onOpenPrograms}:Props) {
 const [email,setEmail]=useState('');
 const [password,setPassword]=useState('');
 const [name,setName]=useState('');
 const [confirmPassword,setConfirmPassword]=useState('');
 const [marketing,setMarketing]=useState(false);
 const [mode,setMode]=useState<AuthMode>('signin');
 const [busy,setBusy]=useState(false);
 const [purchaseBusy,setPurchaseBusy]=useState(false);
 const [message,setMessage]=useState('');
 const signingIn=useRef(false);
 const passwordInput=useRef<React.ComponentRef<typeof TextInput>>(null);
 const deletionRequestId=useRef(newSupportRequestId());
 const watchCourseLifecycle=NativeModules.SoulWalkWatchConnectivityModule as {clearDerivedWatchCourse?:()=>Promise<boolean>}|undefined;
 function selectMode(next:AuthMode){
  if(busy)return;
  setMode(next);setMessage('');setPassword('');setConfirmPassword('');
 }
 async function signIn(){
  if(signingIn.current||busy)return;
  Keyboard.dismiss();
  if(!supabase){setMessage('Account sign-in is temporarily unavailable. Please try again later or contact Soulanova support.');return;}
  if(!email.trim()||!password){setMessage('Enter email and password.');return;}
  signingIn.current=true;
  setBusy(true);setMessage('');
  try{
   const {data,error}=await supabase.auth.signInWithPassword({email:email.trim(),password});
   if(error)throw error;
   if(!data.session)throw new Error('Sign-in did not return a member session. Please try again.');
   setPassword('');setMessage('Signed in successfully.');
  }catch(e){setMessage(e instanceof Error?e.message:'Sign in failed.');}
  finally{signingIn.current=false;setBusy(false);}
 }
 async function createAccount(){
  if(signingIn.current||busy||!supabase)return;
  Keyboard.dismiss();
  if(!email.trim()||password.length<12){setMessage('Enter your email and a password of at least 12 characters.');return;}
  if(password!==confirmPassword){setMessage('Passwords do not match.');return;}
  signingIn.current=true;setBusy(true);setMessage('');
  try{
   const {error}=await supabase.auth.signUp({email:email.trim(),password,options:{
    emailRedirectTo:'https://www.soulanova.com/app/',data:{full_name:name.trim(),marketing_opt_in:marketing,
     marketing_consent_at:marketing?new Date().toISOString():null},
   }});
   if(error)throw error;
   setPassword('');setConfirmPassword('');setMode('signin');
   setMessage('Check your email for a verification link. After confirming your email, return to Soulanova and sign in to choose your membership.');
  }catch(error){setMessage(error instanceof Error?error.message:'Account creation failed. Please try again.');}
  finally{signingIn.current=false;setBusy(false);}
 }
 async function resetPassword(){
  if(signingIn.current||busy||!supabase)return;
  Keyboard.dismiss();
  if(!email.trim()){setMessage('Enter your email address.');return;}
  signingIn.current=true;setBusy(true);setMessage('');
  try{
   const {error}=await supabase.auth.resetPasswordForEmail(email.trim(),{redirectTo:'https://www.soulanova.com/app/?mode=recover'});
   if(error)throw error;
   setMessage('If an account exists for this address, a password reset link will arrive shortly.');
  }catch(error){setMessage(error instanceof Error?error.message:'Password reset is temporarily unavailable.');}
  finally{signingIn.current=false;setBusy(false);}
 }
 function submitAccount(){
  return mode==='signup'?createAccount():mode==='reset'?resetPassword():signIn();
 }
 function requestDeletion(){
  if(!memberId||!emailSignedIn||busy||purchaseBusy)return;
  Alert.alert('Delete your Soulanova account?',
   'Request permanent deletion of your account and associated personal data. Subscription cancellation is managed separately. If you subscribed through Apple, cancel any renewal in Apple Account settings. Support will process your request and provide updates.',[
    {text:'Cancel',style:'cancel'},
    {text:'Request deletion',style:'destructive',onPress:()=>{
     setBusy(true);setMessage('');
     void supportRequest<{ticket:SupportTicket}>('submit',memberId,{}, {
      id:deletionRequestId.current,email:emailSignedIn,category:'login',subject:'Account deletion request',
      description:'I am requesting permanent deletion of my Soulanova account and associated personal data. I understand that any active subscription must be cancelled separately.',
      source:Platform.OS==='ios'?'ios':'android',appVersion:Application.nativeApplicationVersion,
      appBuild:Application.nativeBuildVersion,attachments:[],
     }).then(({ticket})=>{
      setMessage(`Account deletion requested. Your reference is ${ticket.reference}. You can follow the request in Help & Support.`);
     }).catch(error=>setMessage(error instanceof Error?error.message:'The deletion request could not be submitted. Please try again.'))
      .finally(()=>setBusy(false));
    }},
   ]);
 }
 function signOut(){
  if(purchaseBusy||busy)return;
  Alert.alert('Sign out?','Sign out of your Soulanova account on this phone?',[
   {text:'Cancel',style:'cancel'},
   {text:'Sign Out',style:'destructive',onPress:async()=>{
    if(!supabase)return;
    setBusy(true);
    try{await watchCourseLifecycle?.clearDerivedWatchCourse?.();}catch{/* Logout must not be blocked by an unavailable Watch. */}
    try{
     const {error}=await supabase.auth.signOut({scope:'local'});
     setMessage(error?error.message:'Signed out.');
    }catch{setMessage('Could not sign out. Please try again.');}
    finally{setBusy(false);}
   }}
  ]);
 }
 return <KeyboardAvoidingView style={styles.root} behavior={Platform.OS==='ios'?'padding':undefined}>
  <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
   <TouchableOpacity onPress={onBack}><Text style={styles.back}>‹ Back to Soulanova</Text></TouchableOpacity>
   <Text style={styles.heading}>Member Account</Text>
   {emailSignedIn?<>
    <Text style={styles.info}>Signed in as</Text><Text style={styles.email}>{emailSignedIn}</Text>
    {appleMembershipEnabled&&memberId&&onMembershipChanged&&onOpenPrograms&&<AppleMembershipPanel key={memberId} memberId={memberId} onMembershipChanged={onMembershipChanged} onContinue={onOpenPrograms} onSupport={onOpenSupport} onBusyChange={setPurchaseBusy}/>}
    <TouchableOpacity style={styles.button} accessibilityRole="button" accessibilityState={{disabled:busy||purchaseBusy,busy}} onPress={signOut} disabled={busy||purchaseBusy}><Text style={styles.buttonText}>{busy?'Please wait…':'Sign Out'}</Text></TouchableOpacity>
    {appleMembershipEnabled&&memberId&&<TouchableOpacity accessibilityRole="button" disabled={busy||purchaseBusy} onPress={requestDeletion} style={styles.settingsLink}><Ionicons name="trash-outline" size={19} color="#9B3030"/><Text style={[styles.settingsLinkText,{color:'#9B3030'}]}>Request account deletion</Text></TouchableOpacity>}
   </>:<>
    {appleMembershipEnabled&&<View style={styles.authModes}>
     {([['signin','Sign in'],['signup','Create account'],['reset','Forgot password?']] as const).map(([value,label])=><TouchableOpacity key={value} accessibilityRole="button" accessibilityState={{selected:mode===value,disabled:busy}} disabled={busy} onPress={()=>selectMode(value)} style={[styles.mode,mode===value&&styles.modeSelected]}><Text style={[styles.modeText,mode===value&&styles.modeTextSelected]}>{label}</Text></TouchableOpacity>)}
    </View>}
    <Text style={styles.info}>{mode==='signup'?'Create one account for your Soulanova membership on the app and website.':mode==='reset'?'We’ll send a secure password reset link.':'Sign in with your existing Soulanova account.'}</Text>
    {mode==='signup'&&<TextInput style={styles.input} value={name} onChangeText={setName} placeholder="Your name (optional)" autoComplete="name" accessibilityLabel="Your name" maxLength={80}/>}
    <TextInput style={styles.input} value={email} onChangeText={setEmail} placeholder="Email address" autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="username" accessibilityLabel="Email address" returnKeyType="next" submitBehavior="submit" onSubmitEditing={()=>passwordInput.current?.focus()}/>
    {mode!=='reset'&&<TextInput ref={passwordInput} style={styles.input} value={password} onChangeText={setPassword} placeholder={mode==='signup'?'Password (at least 12 characters)':'Password'} autoCapitalize="none" autoCorrect={false} secureTextEntry autoComplete={mode==='signup'?'new-password':'current-password'} accessibilityLabel="Password" returnKeyType={mode==='signup'?'next':'go'} onSubmitEditing={mode==='signin'?signIn:undefined}/>}
    {mode==='signup'&&<>
     <TextInput style={styles.input} value={confirmPassword} onChangeText={setConfirmPassword} placeholder="Confirm password" autoCapitalize="none" secureTextEntry autoComplete="new-password" accessibilityLabel="Confirm password" returnKeyType="go" onSubmitEditing={submitAccount}/>
     <TouchableOpacity accessibilityRole="checkbox" accessibilityState={{checked:marketing}} onPress={()=>setMarketing(value=>!value)} style={styles.marketing}><Ionicons name={marketing?'checkbox':'square-outline'} color="#086B63" size={22}/><Text style={styles.marketingText}>Email me wellness tips and launch news (optional).</Text></TouchableOpacity>
     <Text style={styles.info}>By creating an account you agree to our <Text accessibilityRole="link" style={styles.legal} onPress={()=>void Linking.openURL('https://www.soulanova.com/terms/').catch(()=>undefined)}>Terms of Service</Text> and <Text accessibilityRole="link" style={styles.legal} onPress={()=>void Linking.openURL('https://www.soulanova.com/privacy/').catch(()=>undefined)}>Privacy Policy</Text>.</Text>
    </>}
    <TouchableOpacity style={styles.button} accessibilityRole="button" accessibilityState={{disabled:busy,busy}} onPress={submitAccount} disabled={busy}><Text style={styles.buttonText}>{busy?(mode==='signup'?'Creating account…':mode==='reset'?'Sending reset email…':'Signing in…'):mode==='signup'?'Create account':mode==='reset'?'Send reset email':'Sign In'}</Text></TouchableOpacity>
   </>}
   {!!message&&<Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.info}>{message}</Text>}
   {onOpenNotifications&&<TouchableOpacity accessibilityRole="button" accessibilityLabel="Notifications and reminders" onPress={onOpenNotifications} style={styles.settingsLink}><Ionicons name="notifications-outline" size={19} color="#086B63"/><Text style={styles.settingsLinkText}>Notifications & Reminders</Text><Ionicons name="chevron-forward" size={18} color="#086B63"/></TouchableOpacity>}
   {onOpenSupport&&<TouchableOpacity accessibilityRole="button" accessibilityLabel="Help and Support" onPress={onOpenSupport} style={styles.settingsLink}><Ionicons name="help-circle-outline" size={19} color="#086B63"/><Text style={styles.settingsLinkText}>Help &amp; Support</Text><Ionicons name="chevron-forward" size={18} color="#086B63"/></TouchableOpacity>}
   <TouchableOpacity
    accessibilityRole="link"
    style={styles.settingsLink}
    onPress={() => {
     void Linking.openURL('https://www.soulanova.com/privacy').catch(() => {
      Alert.alert('Privacy Policy', 'Visit soulanova.com/privacy in your browser.');
     });
    }}>
    <Ionicons name="shield-checkmark-outline" size={19} color="#086B63"/>
    <Text style={styles.settingsLinkText}>Privacy Policy</Text>
    <Ionicons name="open-outline" size={18} color="#086B63"/>
   </TouchableOpacity>
  </ScrollView>
 </KeyboardAvoidingView>;
}
const styles=StyleSheet.create(premiumStyles({
 root:{flex:1,backgroundColor:'#F7F8F5'},
 content:{paddingHorizontal:24,paddingTop:Platform.OS==='ios'?78:55,paddingBottom:40},
 back:{fontSize:16,color:'#086B63',fontWeight:'700',marginBottom:26},
 heading:{fontSize:32,fontWeight:'800',color:'#173238',marginBottom:16},
 info:{color:'#607B74',fontSize:15,marginBottom:18},
 email:{fontSize:18,fontWeight:'700',color:'#173238',marginBottom:22},
 input:{backgroundColor:'white',padding:16,borderRadius:12,borderWidth:1,borderColor:'#D9E7E1',fontSize:16,marginBottom:13},
 button:{backgroundColor:'#086B63',padding:17,borderRadius:12,alignItems:'center',marginBottom:18},
 buttonText:{color:'white',fontWeight:'800',fontSize:16},
 authModes:{flexDirection:'row',flexWrap:'wrap',gap:8,marginBottom:16},mode:{minHeight:44,padding:10,borderRadius:10,borderWidth:1,borderColor:'#D9E7E1',justifyContent:'center'},modeSelected:{backgroundColor:'#086B63'},modeText:{color:'#086B63',fontWeight:'700'},modeTextSelected:{color:'white'},
 marketing:{flexDirection:'row',alignItems:'center',minHeight:44,gap:8,marginBottom:12},marketingText:{flex:1,color:'#607B74',fontSize:14},legal:{color:'#086B63',textDecorationLine:'underline',fontWeight:'600'},
 settingsLink:{backgroundColor:'white',borderWidth:1,borderColor:'#D9E7E1',borderRadius:12,paddingHorizontal:14,paddingVertical:13,marginBottom:16,flexDirection:'row',alignItems:'center',gap:10},
 settingsLinkText:{flex:1,color:'#086B63',fontWeight:'800',fontSize:14}
},{"heading":"title","info":"body","back":"backLink","input":"input","button":"primary","buttonText":"primaryText","settingsLink":"surface"}));
