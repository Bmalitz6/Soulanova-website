import React from 'react';
import {Linking,Pressable,Text,View} from 'react-native';
import type{DiscoveryCourse}from'../domain/teeTimes/types';
import{bookingLinks,BookingHandoffError,openVerifiedBooking,openVerifiedRegistration,openVerifiedPhone}from'../data/teeTimes/bookingLinks';
import{colors,s}from'./ui';
import{accessPresentation}from'../data/teeTimes/courseAccess';
export function TeeTimeActions({course,onMessage}:{course:DiscoveryCourse;onMessage:(message:string,error?:boolean)=>void}){
 // Resolve canonical evidence, not caller-supplied phone/registration properties.
 const access=accessPresentation(course.providerAccess);
 const notice=course.source==='course-api'?<View testID="provider-course-access" style={{gap:3}}><Text style={[s.note,{fontWeight:'600'}]}>{access.label}</Text><Text style={s.note}>{access.guidance}</Text><Text style={[s.note,{fontSize:11}]}>{access.provenance}</Text></View>:null;
 const booking=course.booking&&bookingLinks.find(b=>b.key===course.booking?.key&&b.url===course.booking.url);
 async function act(action:'book'|'register'|'phone'){
  if(!booking)return;onMessage('');
  try{
   if(action==='book'){await openVerifiedBooking(booking.key,booking.url,url=>Linking.openURL(url));onMessage('Link handed to your browser. Website loading and availability must be checked there. No booking is confirmed in SoulGolf.');}
   else if(action==='register'&&booking.registration){await openVerifiedRegistration(booking.key,booking.registration.url,url=>Linking.openURL(url));onMessage('Official account page opened in your browser. Soulanova has not created an account. '+booking.registration.instructions);}
   else if(action==='phone'&&booking.phone){await openVerifiedPhone(booking.key,booking.phone.e164,url=>Linking.openURL(url));onMessage('Phone app opened. Confirm the call there. No call is confirmed by SoulGolf.');}
  }catch(error){onMessage(error instanceof BookingHandoffError?error.message:'Could not open this course action. No booking, account or call was confirmed.',true);}
 }
 const button=(label:string,action:'book'|'register'|'phone',secondary=false)=><Pressable accessibilityRole="button" accessibilityLabel={`${label} · ${course.name}`} onPress={()=>void act(action)} style={[s.button,secondary&&s.secondary,{paddingVertical:9,minHeight:44,...(secondary?{flexGrow:1,flexBasis:130}:{})}]}><Text style={[s.buttonText,secondary&&{color:colors.deep}]}>{label}</Text></Pressable>;
 if(!booking)return<View style={{gap:7}}>{notice}<Text style={s.note}>No verified reservation link, account-registration page or phone contact is installed for this course. A provider classification does not verify booking access.</Text></View>;
 return<View style={{gap:7}}>
  {notice}
  <Text style={s.note}>{booking.accessNote??'Confirm course access and booking requirements directly.'}</Text>
  {button('Book a Tee Time','book')}
  <View style={{flexDirection:'row',flexWrap:'wrap',gap:7}}>
   {booking.registration&&button(booking.registration.label??'Create a Course Account','register',true)}
   {booking.phone&&button(booking.phone.department==='pro-shop'?'Call Pro Shop':booking.phone.department==='club'?'Call Club':'Call Course','phone',true)}
  </View>
  {booking.registration?<Text style={s.note}>{booking.registration.instructions}</Text>:<Text style={s.note}>Self-registration is not verified. Use the official booking page for account options, or ask the course.</Text>}
  {booking.phone&&<Text style={s.note}>{booking.phone.display}{booking.phone.department==='pro-shop'?' · Pro Shop':' · Main course contact; ask for the pro shop.'}</Text>}
 </View>;
}
