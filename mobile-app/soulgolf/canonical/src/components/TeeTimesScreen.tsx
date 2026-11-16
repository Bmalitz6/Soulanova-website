import React,{useEffect,useRef}from'react';
import{AppState,Keyboard,Linking,Pressable,Text,View}from'react-native';
import{Button,Card,colors,Field,Note,s,Title}from'./ui';
import{localDate,initialFilters,validateFilters}from'../domain/teeTimes/types';
import type{DiscoveryCourse,TeeCourseDiscoveryProvider,TeeFilters}from'../domain/teeTimes/types';
import{openVerifiedBooking,BookingHandoffError}from'../data/teeTimes/bookingLinks';
export type TeeSession={filters:TeeFilters;courses:DiscoveryCourse[];loading:boolean;searched:boolean;notice:string;error:string;nextOffset?:number};
export const initialTeeSession=():TeeSession=>({filters:initialFilters(),courses:[],loading:false,searched:false,notice:'',error:''});
export function TeeTimesScreen({session,onChange,provider,canUseCourse,onUseCourse,onFindCourse,onNearby}:{onNearby?:(signal?:AbortSignal)=>Promise<{latitude:number;longitude:number}>;session:TeeSession;onChange:React.Dispatch<React.SetStateAction<TeeSession>>;provider:TeeCourseDiscoveryProvider;canUseCourse:(c:DiscoveryCourse)=>boolean;onUseCourse:(c:DiscoveryCourse)=>void;onFindCourse:(name:string,zip?:string)=>void}){
 const request=useRef<AbortController|null>(null);
 useEffect(()=>{const sub=AppState.addEventListener('change',state=>{if(state==='background'){request.current?.abort();onChange(s=>({...s,loading:false}));}});return()=>{sub.remove();request.current?.abort();onChange(s=>({...s,loading:false}));};},[onChange]);
 const edit=(patch:Partial<TeeFilters>)=>{request.current?.abort();onChange(s=>({...s,filters:{...s.filters,...patch},courses:[],searched:false,loading:false,error:'',notice:'',nextOffset:undefined}));};
 async function search(more=false,nearby=false){Keyboard.dismiss();request.current?.abort();const controller=new AbortController();request.current=controller;const filters={...session.filters};onChange(s=>({...s,loading:true,error:'',notice:'',...(!more?{courses:[],nextOffset:undefined}: {})}));
  try{const result=nearby?await(async()=>{if(!onNearby||!provider.searchNearby)throw Error('Nearby search unavailable. Use city or ZIP.');validateFilters({...filters,location:'',courseName:filters.courseName||'Nearby'});const origin=await onNearby(controller.signal);if(controller.signal.aborted)throw Error('Search cancelled.');return provider.searchNearby(filters,origin,controller.signal);})():await provider.search(filters,controller.signal,more?session.nextOffset:0);if(controller.signal.aborted)return;onChange(s=>({...s,courses:more?[...new Map([...s.courses,...result.courses].map(c=>[c.key,c])).values()]:result.courses,searched:true,notice:result.note,nextOffset:nearby?undefined:result.nextOffset}));}
  catch(e){if(!controller.signal.aborted)onChange(s=>({...s,searched:true,error:e instanceof Error?e.message:'Course discovery unavailable.'}));}
  finally{if(!controller.signal.aborted)onChange(s=>({...s,loading:false}));}
 }
 async function open(course:DiscoveryCourse){if(!course.booking)return;onChange(s=>({...s,error:''}));try{await openVerifiedBooking(course.booking.key,course.booking.url,url=>Linking.openURL(url));onChange(s=>({...s,notice:'Link handed to your browser. Website loading and availability must be checked there. No booking is confirmed in SoulGolf. Enter your date, party size and time preferences on that site.'}));}catch(error){onChange(s=>({...s,error:error instanceof BookingHandoffError?error.message:'SoulGolf could not complete the browser handoff. No booking was made.'}));}}
 const choices=<T extends string|number,>(label:string,items:readonly{value:T;label:string}[],value:T,onPick:(v:T)=>void)=><View style={{gap:5}}><Text style={s.label}>{label}</Text><View style={{flexDirection:'row',flexWrap:'wrap',gap:6}}>{items.map(item=><Pressable key={String(item.value)} accessibilityRole="button" accessibilityLabel={`${label}: ${item.label}`} accessibilityState={{selected:item.value===value}} onPress={()=>onPick(item.value)} style={{minHeight:44,minWidth:50,paddingHorizontal:10,alignItems:'center',justifyContent:'center',borderRadius:7,backgroundColor:value===item.value?colors.forest:'#E6EBDE'}}><Text style={{fontSize:13,color:value===item.value?'white':colors.forest,fontWeight:'600'}}>{item.label}</Text></Pressable>)}</View></View>;
 return<View testID="tee-times-screen" style={{gap:10}}>
 <Title>Find Tee Times</Title><Text style={{fontSize:13,lineHeight:18,color:colors.forest}}>Find courses and open verified reservation pages. Live tee times and prices are not connected.</Text>
 <Button title="Find Courses Near Me" disabled={session.loading||!onNearby} onPress={()=>void search(false,true)}/>
 <Text style={s.note}>Only when tapped: use a one-time location to search OpenGolfAPI. No route tracking or saved location. Prefer not to share location? Enter a city/state or ZIP below.</Text>
 <Field label="Location or ZIP" value={session.filters.location} onChangeText={location=>edit({location})} placeholder="10916 or City, ST"/>
 <Field label="Course name · optional" value={session.filters.courseName} onChangeText={courseName=>edit({courseName})} placeholder="Course name"/>
 <Field label="Date · YYYY-MM-DD" value={session.filters.date} onChangeText={date=>edit({date})} placeholder="YYYY-MM-DD"/>
 <View style={{flexDirection:'row',gap:8}}><Button title="Today" secondary onPress={()=>edit({date:localDate()})}/><Button title="Tomorrow" secondary onPress={()=>{const date=new Date();date.setDate(date.getDate()+1);edit({date:localDate(date)});}}/></View>
 {choices('Golfers',[1,2,3,4].map(n=>({value:n,label:String(n)})),session.filters.golfers,golfers=>edit({golfers}))}
 {choices('Preferred time',[{value:'any',label:'Any'},{value:'morning',label:'Morning'},{value:'afternoon',label:'Afternoon'},{value:'evening',label:'Evening'}] as const,session.filters.timeRange,timeRange=>edit({timeRange}))}
 {choices('Search radius',[5,10,25,50].map(n=>({value:n as 5|10|25|50,label:`${n} mi`})),session.filters.radiusMiles,radiusMiles=>edit({radiusMiles}))}
 <Text style={{fontSize:11,lineHeight:16,color:colors.muted}}>Date, golfers and time are planning preferences, not availability filters. Confirm local course time and pricing externally. Radius applies to nearby and ZIP-located results; city/name-only results have no radius guarantee; pricing filters are unavailable.</Text>
 <Button title={session.loading?'Finding courses…':'Find courses & booking links'} disabled={session.loading} onPress={()=>void search()}/>
 <Button title="Browse verified Hudson Valley links" secondary disabled={session.loading} onPress={()=>{request.current?.abort();const result=provider.directory();onChange(s=>({...s,courses:result.courses,notice:result.note,error:'',searched:true,nextOffset:undefined,loading:false}));}}/>
 {session.loading&&<Text accessibilityRole="progressbar">Finding courses…</Text>}
 {!!session.error&&<Text accessibilityRole="alert" style={s.error}>{session.error}</Text>}
 {!!session.notice&&<Note>{session.notice}</Note>}
 {session.searched&&!session.loading&&!session.courses.length&&<View testID="tee-empty"><Text style={s.label}>No matching courses found in this result page.</Text><Note>Try another ZIP/course name, widen the radius, load another page, or browse the limited verified local directory. This does not mean tee times are sold out.</Note></View>}
 {session.courses.map(c=><Card key={c.key} testID={`tee-result-${c.key}`} style={{padding:12,gap:8}}>
 <Text style={{fontSize:17,fontWeight:'700',color:colors.forest}}>{c.name}</Text><Text style={s.note}>{c.city||'City unavailable'}, {c.state||'State unavailable'}{c.zip?` ${c.zip}`:''}</Text>
 <Text style={{fontSize:12,color:colors.muted}}>{c.distanceMiles===undefined?'Distance unavailable · radius not verified':`${c.distanceMiles.toFixed(1)} mi · approx. straight-line course distance`}{c.source==='verified-directory'?' · Curated official-link directory':''}</Text>
 {c.booking?<><Text style={{fontSize:12,lineHeight:17,color:colors.ink}}>{c.booking.note}</Text><Text style={{fontSize:11,color:colors.muted}}>Published link checked {c.booking.verifiedOn} · {c.booking.access==='members'?'Member access':'External reservations'} · no availability supplied</Text><Button title={`Open official reservations · ${c.name}`} onPress={()=>void open(c)}/></>:<Text style={s.note}>No verified booking link is installed for this course.</Text>}
 {canUseCourse(c)?<Button title={`Use course for a round · ${c.name}`} secondary onPress={()=>onUseCourse(c)}/>:<Button title={`Find matching course data · ${c.name}`} secondary onPress={()=>onFindCourse(c.name,c.zip)}/>}
 </Card>)}
 {session.nextOffset!==undefined&&<Button title="Load more courses" secondary disabled={session.loading} onPress={()=>void search(true)}/>}
 <Text style={{fontSize:11,lineHeight:16,color:colors.muted}}>Discovery: OpenGolfAPI / OpenStreetMap (ODbL); ZIP: Zippopotam.us / GeoNames. Directory links: course-published sources. Opening a site never creates a booking or round. Filters stay in this app session when you return.</Text>
 </View>;
}
