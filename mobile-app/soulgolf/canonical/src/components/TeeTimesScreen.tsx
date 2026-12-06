import React,{useEffect,useRef}from'react';
import{AppState,Keyboard,Pressable,Text,View}from'react-native';
import{Button,Card,colors,Field,Note,s,Title}from'./ui';
import{localDate,initialFilters,validateCourseDiscoveryFilters,validateFilters}from'../domain/teeTimes/types';
import type{DiscoveryCourse,TeeCourseDiscoveryProvider,TeeFilters}from'../domain/teeTimes/types';
import{TeeTimeActions}from'./TeeTimeActions';
export type TeeSession={filters:TeeFilters;courses:DiscoveryCourse[];loading:boolean;searched:boolean;notice:string;error:string;nextOffset?:number};
export const initialTeeSession=():TeeSession=>({filters:initialFilters(),courses:[],loading:false,searched:false,notice:'',error:''});
function TeeChoices<T extends string|number>({label,items,value,onPick}:{label:string;items:readonly{value:T;label:string}[];value:T;onPick:(v:T)=>void}){return <View style={{gap:5}}><Text style={s.label}>{label}</Text><View style={{flexDirection:'row',flexWrap:'wrap',gap:6}}>{items.map(item=><Pressable key={String(item.value)} accessibilityRole="button" accessibilityLabel={`${label}: ${item.label}`} accessibilityState={{selected:item.value===value}} onPress={()=>onPick(item.value)} style={{minHeight:44,minWidth:50,paddingHorizontal:10,alignItems:'center',justifyContent:'center',borderRadius:7,backgroundColor:value===item.value?colors.forest:'#E6EBDE'}}><Text style={{fontSize:13,color:value===item.value?'white':colors.forest,fontWeight:'600'}}>{item.label}</Text></Pressable>)}</View></View>;}
export function TeeTimesScreen({session,onChange,provider,canUseCourse,onUseCourse,onFindCourse,onNearby}:{onNearby?:(signal?:AbortSignal)=>Promise<{latitude:number;longitude:number}>;session:TeeSession;onChange:React.Dispatch<React.SetStateAction<TeeSession>>;provider:TeeCourseDiscoveryProvider;canUseCourse:(c:DiscoveryCourse)=>boolean;onUseCourse:(c:DiscoveryCourse)=>void;onFindCourse:(name:string,zip?:string)=>void}){
 const request=useRef<AbortController|null>(null);
 useEffect(()=>{const sub=AppState.addEventListener('change',state=>{if(state==='background'){request.current?.abort();onChange(s=>({...s,loading:false}));}});return()=>{sub.remove();request.current?.abort();onChange(s=>({...s,loading:false}));};},[onChange]);
 const edit=(patch:Partial<TeeFilters>)=>{request.current?.abort();onChange(s=>({...s,filters:{...s.filters,...patch},courses:[],searched:false,loading:false,error:'',notice:'',nextOffset:undefined}));};
 async function search(more=false,nearby=false){Keyboard.dismiss();request.current?.abort();const controller=new AbortController();request.current=controller;const filters={...session.filters};onChange(s=>({...s,loading:true,error:'',notice:'',...(!more?{nextOffset:undefined}: {})}));
  try{const result=nearby?await(async()=>{if(!onNearby||!provider.searchNearby)throw Error('Nearby search unavailable. Use city or ZIP.');validateCourseDiscoveryFilters({...filters,location:'',courseName:filters.courseName||'Nearby'});const origin=await onNearby(controller.signal);if(controller.signal.aborted)throw Error('Search cancelled.');return provider.searchNearby(filters,origin,controller.signal);})():await provider.search(filters,controller.signal,more?session.nextOffset:0);if(controller.signal.aborted)return;onChange(s=>({...s,courses:more?[...new Map([...s.courses,...result.courses].map(c=>[c.key,c])).values()]:result.courses,searched:true,notice:result.note,error:result.failure??'',nextOffset:nearby?undefined:result.nextOffset}));}
  catch(e){if(!controller.signal.aborted){const error=e instanceof Error?e.message:'Course discovery unavailable.',fallback=provider.fallback?.(filters,undefined,error);onChange(s=>({...s,searched:true,error,...(fallback?{courses:fallback.courses,notice:fallback.note}: {})}));}}
  finally{if(!controller.signal.aborted)onChange(s=>({...s,loading:false}));}
 }

 return<View testID="tee-times-screen" style={{gap:10}}>
 <Title>Find Tee Times</Title><Text style={s.note}>Course booking accounts are separate from Soulanova. Enter any external credentials only on the official course website. Soulanova never collects or stores them. An online account does not guarantee booking eligibility.</Text><Text style={{fontSize:13,lineHeight:18,color:colors.forest}}>Find courses and open verified reservation pages. Live tee times and prices are not connected.</Text>
 <Button title="Find Courses Near Me" disabled={session.loading||!onNearby} onPress={()=>void search(false,true)}/>
 <Text style={s.note}>Only when tapped: use a one-time location to search OpenGolfAPI. No route tracking or saved location. Prefer not to share location? Enter a city/state or ZIP below.</Text>
 <Field label="Location or ZIP" value={session.filters.location} onChangeText={location=>edit({location})} placeholder="10916 or City, ST"/>
 <Field label="Course name · optional" value={session.filters.courseName} onChangeText={courseName=>edit({courseName})} placeholder="Course name"/>
 <Field label="Date · YYYY-MM-DD" value={session.filters.date} onChangeText={date=>edit({date})} placeholder="YYYY-MM-DD"/>
 <View style={{flexDirection:'row',gap:8}}><Button title="Today" secondary onPress={()=>edit({date:localDate()})}/><Button title="Tomorrow" secondary onPress={()=>{const date=new Date();date.setDate(date.getDate()+1);edit({date:localDate(date)});}}/></View>
 <TeeChoices label="Golfers" items={[1,2,3,4].map(n=>({value:n,label:String(n)}))} value={session.filters.golfers} onPick={golfers=>edit({golfers})}/>
 <TeeChoices label="Preferred time" items={[{value:'any',label:'Any'},{value:'morning',label:'Morning'},{value:'afternoon',label:'Afternoon'},{value:'evening',label:'Evening'}] as const} value={session.filters.timeRange} onPick={timeRange=>edit({timeRange})}/>
 <TeeChoices label="Search radius" items={[5,10,25,50].map(n=>({value:n as 5|10|25|50,label:`${n} mi`}))} value={session.filters.radiusMiles} onPick={radiusMiles=>edit({radiusMiles})}/>
 <Text style={{fontSize:11,lineHeight:16,color:colors.muted}}>Date, golfers and time are planning preferences, not availability filters. Confirm local course time and pricing externally. Radius applies to nearby and ZIP-located results; city/name-only results have no radius guarantee; pricing filters are unavailable.</Text>
 <Button title={session.loading?'Finding courses…':'Find courses & booking links'} disabled={session.loading} onPress={()=>void search()}/>
 <Button title="Browse verified Hudson Valley links" secondary onPress={()=>{request.current?.abort();const result=provider.directory();onChange(s=>({...s,courses:result.courses,notice:result.note,error:'',searched:true,nextOffset:undefined,loading:false}));}}/>
 {session.loading&&<Text accessibilityRole="progressbar">Finding courses…</Text>}
 {!!session.error&&<Text accessibilityRole="alert" style={s.error}>{session.error}</Text>}
 {!!session.notice&&<Note>{session.notice}</Note>}
 {session.searched&&!session.loading&&!session.error&&!session.courses.length&&<View testID="tee-empty"><Text style={s.label}>No matching courses found in this result page.</Text><Note>Try another ZIP/course name, widen the radius, load another page, or browse the limited verified local directory. This does not mean tee times are sold out.</Note></View>}
 {!session.searched&&!session.courses.length&&<Note>Verified local course links · not nearby results.</Note>}
 {(session.courses.length?session.courses:!session.searched?provider.directory().courses:[]).map(c=><Card key={c.key} testID={`tee-result-${c.key}`} style={{padding:12,gap:8}}>
 <Text accessibilityRole="header" style={{fontSize:17,lineHeight:22,fontWeight:'700',color:colors.forest}}>{c.name}</Text>
 <Text style={{fontSize:12,color:colors.muted}}>{c.city||'Location unconfirmed'}{c.state?`, ${c.state}`:''} · {typeof c.distanceMiles==='number'&&Number.isFinite(c.distanceMiles)&&c.distanceMiles>=0?`${c.distanceMiles.toFixed(1)} mi · approx. straight-line`:'Distance unavailable'}</Text>
 {!!c.discoveryNote&&<Text style={s.note}>{c.discoveryNote}</Text>}
 <TeeTimeActions course={c} onMessage={(message,error)=>onChange(s=>({...s,error:error?message:'',notice:error?'':message}))} details={canUseCourse(c)?<Button title={`Use course for a round · ${c.name}`} secondary onPress={()=>onUseCourse(c)}/>:<Button title={`Find matching course data · ${c.name}`} secondary onPress={()=>onFindCourse(c.name,c.zip)}/>}/>
 </Card>)}
 {session.nextOffset!==undefined&&<Button title="Load more courses" secondary disabled={session.loading} onPress={()=>void search(true)}/>}
 <Text style={{fontSize:11,lineHeight:16,color:colors.muted}}>Discovery: OpenGolfAPI / OpenStreetMap (ODbL); ZIP: Zippopotam.us / GeoNames. Directory links: course-published sources. Opening a site never creates a booking or round. Filters stay in this app session when you return.</Text>
 </View>;
}
