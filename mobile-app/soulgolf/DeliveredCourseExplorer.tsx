import React,{useEffect,useState}from'react';
import {Pressable,Text,View}from'react-native';
import {deliveredClearMessage,type DeliveredDiagnostic,type DeliveredSnapshot}from'./deliveredCourseState';
import type {WatchDeliveryResult}from'./watchDemo';
import {DeliveredCourseView}from'./DeliveredCourseView';
import {permittedWatchFeedback}from'./watchFeedback';
export function DeliveredCourseExplorer({received,preview,onHole,onEnd,onStatus,diagnostic,onViewMounted,onGeometryLayout,memberSearch,memberPresentation=false,onBack}:{memberSearch?:React.ReactNode;onBack?:()=>void;memberPresentation?:boolean;diagnostic?:DeliveredDiagnostic;onViewMounted?:()=>void;onGeometryLayout?:()=>void;received:DeliveredSnapshot|null;preview:React.ReactNode;onHole:(hole:number,courseId:string|number,teeId:string|number)=>Promise<WatchDeliveryResult>;onEnd:()=>Promise<WatchDeliveryResult>;onStatus:()=>void}){
 const[tab,setTab]=useState<'real'|'preview'>(received?'real':'preview'),[message,setMessage]=useState('');
 const receiptGroup=received?.group;
 useEffect(()=>{if(!memberSearch&&receiptGroup&&tab==='real')onViewMounted?.();},[receiptGroup,tab,onViewMounted,memberSearch]);
 const send=(hole:number,courseId:string|number,teeId:string|number)=>onHole(hole,courseId,teeId);
 if(memberSearch)return memberSearch;
 return<View style={{flex:1,minHeight:0,gap:8}}>
  {(!memberPresentation||!!received)&&<View style={{flexDirection:'row',gap:6}}>{(['real','preview']as const).map(v=><Pressable key={v} accessibilityRole="button" accessibilityLabel={v==='real'?'Received real STRACKA course':'Decorative preview and fictional demo'} accessibilityState={{selected:tab===v}} onPress={()=>setTab(v)} style={{minHeight:44,padding:10,flex:1,borderRadius:10,backgroundColor:tab===v?'#DDEAE2':'#FFFDF7'}}><Text>{v==='real'?(memberPresentation?'Received course':'Received STRACKA'):'Preview / demo'}</Text></Pressable>)}</View>}
  {tab==='preview'?(memberPresentation?preview:<><Text>Decorative OSM preview / fictional demo. These are not received STRACKA geometry or surveyed imagery.</Text>{preview}</>):received?<>
   {onBack&&<Pressable accessibilityRole="button" accessibilityLabel="Back to SoulGolf Clubhouse" onPress={onBack} style={{minHeight:44,justifyContent:'center'}}><Text>‹ SoulGolf</Text></Pressable>}
   <View style={{flexDirection:'row',flexWrap:'wrap'}}><Pressable accessibilityRole="button" onPress={()=>{void send(received.selection.hole,received.selection.courseId,received.selection.teeId);}} style={{minHeight:44,padding:10}}><Text>Send selected hole to Watch</Text></Pressable><Pressable accessibilityRole="button" onPress={()=>{void onEnd().then(v=>setMessage(v.accepted?'Round ended.':'Round end queued or awaiting acknowledgment.'));}} style={{minHeight:44,padding:10}}><Text>End Round</Text></Pressable></View>
   <Text accessibilityLiveRegion="polite">{received.watch?'Hole '+received.watch.hole+' · '+(received.watch.phase==='verifying'?'Verifying Watch delivery…':received.watch.phase==='pending'?'Watch acknowledgment pending…':permittedWatchFeedback({accepted:received.watch.phase==='acknowledged',reason:received.watch.reason})):'Selected hole has not been sent to Watch.'}</Text>
   {!memberPresentation&&<Text>{diagnostic?.stage==='map-laid-out'?'Real map layout received':diagnostic?.stage==='view-mounted'?'Real course view mounted':'Receipt published in member RAM'}</Text>}
   <Text accessibilityLiveRegion="polite">{message}</Text>
   <DeliveredCourseView onGeometryLayout={onGeometryLayout} group={received.group} initialSelection={received.selection} onHole={(h,c,t)=>{void send(h.number,c,t);}}/>
  </>:<><Text>Received STRACKA data is not available in this active session. It may have expired or cleared. No decorative replacement or automatic download is shown.</Text>{diagnostic&&<Text accessibilityLiveRegion="polite">{deliveredClearMessage(diagnostic)}</Text>}<Pressable accessibilityRole="button" onPress={memberPresentation?()=>setTab('preview'):onStatus} style={{minHeight:44,padding:10}}><Text>{memberPresentation?'Return to course previews':'View connection status'}</Text></Pressable></>}
 </View>;
}
