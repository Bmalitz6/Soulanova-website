import React from 'react';
import {Linking,Pressable,Text,View} from 'react-native';
import type{DiscoveryCourse}from'../domain/teeTimes/types';
import{bookingLinks,BookingHandoffError,openVerifiedBooking,openVerifiedRegistration,openVerifiedPhone}from'../data/teeTimes/bookingLinks';
import{colors,s}from'./ui';
import{accessPresentation}from'../data/teeTimes/courseAccess';
export function TeeTimeActions({course,onMessage,details}:{course:DiscoveryCourse;onMessage:(message:string,error?:boolean)=>void;details?:React.ReactNode}){
 const[expanded,setExpanded]=React.useState<'help'|'details'|null>(null);
 // Resolve canonical evidence, not caller-supplied phone/registration properties.
 const access=accessPresentation(course.providerAccess);
 const booking=course.booking&&bookingLinks.find(b=>b.key===course.booking?.key&&b.url===course.booking.url);
 const status=course.source==='course-api'&&course.providerAccess?.kind==='par3'?'Par-3 · access unconfirmed (reported)':course.source==='course-api'&&course.providerAccess?`${access.label} · provider-reported${booking?.access==='members'?' · member booking':''}`:booking?.access==='members'?'Private · member booking':booking?.access==='public'?'Public listing · confirm eligibility':'Access unconfirmed';
 async function act(action:'book'|'register'|'phone'){
  if(!booking)return;onMessage('');
  try{
   if(action==='book'){await openVerifiedBooking(booking.key,booking.url,url=>Linking.openURL(url));onMessage('Link handed to your browser. Website loading and availability must be checked there. No booking is confirmed in SoulGolf.');}
   else if(action==='register'&&booking.registration){await openVerifiedRegistration(booking.key,booking.registration.url,url=>Linking.openURL(url));onMessage('Account link handed to your browser. Complete registration only on the official site; Soulanova has not created an account.');}
   else if(action==='phone'&&booking.phone){await openVerifiedPhone(booking.key,booking.phone.e164,url=>Linking.openURL(url));onMessage('Phone app opened. Confirm the call there. No call is confirmed by SoulGolf.');}
  }catch(error){onMessage(error instanceof BookingHandoffError?error.message:'Could not open this course action. No booking, account or call was confirmed.',true);}
 }
 const button=(label:string,action:'book'|'register'|'phone',secondary=false,visibleLabel=label)=><Pressable testID={`tee-action-${action}`} accessibilityRole="button" accessibilityLabel={`${label} · ${course.name}`} onPress={()=>void act(action)} style={[s.button,secondary&&s.secondary,{paddingVertical:8,minHeight:44,...(secondary?{flexGrow:1,flexBasis:105}:{})}]}><Text style={[s.buttonText,{fontSize:secondary?13:15},secondary&&{color:colors.deep}]}>{visibleLabel}</Text></Pressable>;
 const disclosure=(label:string,panel:'help'|'details')=><Pressable testID={`tee-disclosure-${panel}`} accessibilityRole="button" accessibilityLabel={`${label} · ${course.name}`} accessibilityState={{expanded:expanded===panel}} onPress={()=>setExpanded(value=>value===panel?null:panel)} style={{minHeight:44,paddingHorizontal:4,justifyContent:'center'}}><Text style={{color:colors.deep,fontSize:12,fontWeight:'600'}}>{label} {expanded===panel?'−':'+'}</Text></Pressable>;
 return<View style={{gap:6}}>
  <Text testID="course-access-status" style={[s.note,{fontSize:12,fontWeight:'600'}]}>{status}</Text>
  {booking?button('Book a Tee Time','book'):<Text style={s.note}>Booking link not verified.</Text>}
  <View style={{flexDirection:'row',flexWrap:'wrap',gap:6}}>
   {booking?.registration&&button(booking.registration.label??'Create a Course Account','register',true,'Create Account')}
   {booking?.phone&&button(booking.phone.department==='pro-shop'?'Call Pro Shop':booking.phone.department==='club'?'Call Club':'Call Course','phone',true)}
  </View>
  {booking&&!booking.registration&&<Text style={[s.note,{fontSize:12}]}>Signup link not verified.</Text>}
  <View style={{flexDirection:'row',flexWrap:'wrap',justifyContent:'space-between',gap:8}}>
   {disclosure('Account help','help')}{disclosure('View Course Details','details')}
  </View>
  {expanded==='help'&&<View testID="tee-account-help" style={{gap:6,borderTopWidth:1,borderColor:colors.line,paddingTop:8}}>
   <Text style={s.note}>{booking?.registration?.instructions??'No verified signup page is installed. Use the official booking portal, when available, or ask the course about registration.'}</Text>
   <Text style={s.note}>Course booking credentials are separate from Soulanova. Enter them only on the official course website; Soulanova never collects or stores them. Creating an account does not guarantee tee-time eligibility.</Text>
  </View>}
  {expanded==='details'&&<View testID="tee-course-details" style={{gap:6,borderTopWidth:1,borderColor:colors.line,paddingTop:8}}>
   <Text style={s.note}>{course.city||'City unavailable'}, {course.state||'State unavailable'}{course.zip?` ${course.zip}`:''}</Text>
   <Text style={s.note}>{access.guidance}</Text>
   <Text style={s.note}>{course.source==='course-api'?access.provenance:'Course-published booking directory · not a provider classification.'}</Text>
   {booking?<><Text style={s.note}>{booking.accessNote??'Confirm access with the course.'}</Text><Text style={s.note}>Official booking link checked {booking.verifiedOn}. No live availability or prices supplied.</Text>{booking.phone&&<Text style={s.note}>{booking.phone.display}{booking.phone.department==='pro-shop'?' · Pro Shop':' · Main course contact; ask for the pro shop.'}</Text>}</>:<Text style={s.note}>No verified reservation link, account-registration page or phone contact is installed for this course.</Text>}
   <Text style={s.note}>Distances, when supplied, are approximate straight-line distances to course coordinates, not driving routes or hole yardages.</Text>
   {details}
  </View>}
 </View>;
}
