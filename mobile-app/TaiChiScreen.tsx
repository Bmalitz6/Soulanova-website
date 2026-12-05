import React from 'react';
import {Pressable, SafeAreaView, Text, View} from 'react-native';
import {supabase,supabaseProjectUrl} from './supabase';
import TaiChiMemberScreen from './TaiChiMemberExperience';
import {getTaiChiMediaEndpoint} from './taiChi/mediaEndpoint';
export default function TaiChiScreen({onBack,onSignIn,memberId}:{onBack:()=>void;onSignIn?:()=>void;memberId:string|null}){
 if(!supabase)return <SafeAreaView style={{flex:1,backgroundColor:'#f8f6ef'}}><View style={{flex:1,paddingHorizontal:22,paddingTop:26,gap:14}}><Pressable accessibilityRole="button" onPress={onBack} style={{minHeight:44,justifyContent:'center'}}><Text style={{color:'#173e30',fontWeight:'600'}}>‹ Back to programs</Text></Pressable><Text accessibilityRole="header" style={{fontFamily:'Georgia',fontSize:24,lineHeight:30,color:'#173e30'}}>Sign in to enjoy Tai Chi</Text><Text style={{fontSize:14,lineHeight:21,color:'#52685D'}}>Account sign-in is temporarily unavailable. Please try again later or contact Soulanova support.</Text>{onSignIn?<Pressable accessibilityRole="button" onPress={onSignIn} style={{alignSelf:'flex-start',minHeight:46,paddingHorizontal:18,borderRadius:13,alignItems:'center',justifyContent:'center',backgroundColor:'#173e30'}}><Text style={{color:'#fff',fontSize:14,fontWeight:'600'}}>Open member sign-in</Text></Pressable>:null}</View></SafeAreaView>;
 const mediaEndpoint=getTaiChiMediaEndpoint(supabaseProjectUrl);
 return <TaiChiMemberScreen key={memberId??'signed-out'} onBack={onBack} onSignIn={onSignIn} memberId={memberId} auth={supabase.auth} mediaEndpoint={mediaEndpoint}/>;
}
