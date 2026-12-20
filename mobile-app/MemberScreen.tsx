import { premiumStyles } from './design/styles';
import React, {useRef, useState} from 'react';
import {Alert, Keyboard, KeyboardAvoidingView, Linking, NativeModules, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import {supabase} from './supabase';

export default function MemberScreen({onBack, emailSignedIn, onOpenNotifications,onOpenSupport}:{onBack:()=>void;emailSignedIn:string|null;onOpenNotifications?:()=>void;onOpenSupport?:()=>void}) {
 const [email,setEmail]=useState('');
 const [password,setPassword]=useState('');
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState('');
 const signingIn=useRef(false);
 const passwordInput=useRef<React.ComponentRef<typeof TextInput>>(null);
 const watchCourseLifecycle=NativeModules.SoulWalkWatchConnectivityModule as {clearDerivedWatchCourse?:()=>Promise<boolean>}|undefined;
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
 function signOut(){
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
    <TouchableOpacity style={styles.button} accessibilityRole="button" accessibilityState={{disabled:busy,busy}} onPress={signOut} disabled={busy}><Text style={styles.buttonText}>{busy?'Signing out…':'Sign Out'}</Text></TouchableOpacity>
   </>:<>
    <Text style={styles.info}>Sign in with your existing Soulanova account.</Text>
    <TextInput style={styles.input} value={email} onChangeText={setEmail} placeholder="Email address" autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="username" accessibilityLabel="Email address" returnKeyType="next" submitBehavior="submit" onSubmitEditing={()=>passwordInput.current?.focus()}/>
    <TextInput ref={passwordInput} style={styles.input} value={password} onChangeText={setPassword} placeholder="Password" autoCapitalize="none" autoCorrect={false} secureTextEntry autoComplete="current-password" accessibilityLabel="Password" returnKeyType="go" onSubmitEditing={signIn}/>
    <TouchableOpacity style={styles.button} accessibilityRole="button" accessibilityState={{disabled:busy,busy}} onPress={signIn} disabled={busy}><Text style={styles.buttonText}>{busy?'Signing in…':'Sign In'}</Text></TouchableOpacity>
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
 settingsLink:{backgroundColor:'white',borderWidth:1,borderColor:'#D9E7E1',borderRadius:12,paddingHorizontal:14,paddingVertical:13,marginBottom:16,flexDirection:'row',alignItems:'center',gap:10},
 settingsLinkText:{flex:1,color:'#086B63',fontWeight:'800',fontSize:14}
},{"heading":"title","info":"body","back":"backLink","input":"input","button":"primary","buttonText":"primaryText","settingsLink":"surface"}));
