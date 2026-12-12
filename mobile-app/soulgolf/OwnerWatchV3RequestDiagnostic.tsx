import React,{useCallback,useState} from 'react';
import {Pressable,Text,View} from 'react-native';
import {colors,spacing,typography} from '../design/tokens';
import {readWatchV3Diagnostics,type WatchV3Diagnostic} from './watchV3RequestDiagnostics';

/** Read-only owner-field view of the last bounded V3 request-path stages. */
export function OwnerWatchV3RequestDiagnostic({enabled,memberId}:{enabled:boolean;memberId:string}){
 const [events,setEvents]=useState<WatchV3Diagnostic[]>([]);const [busy,setBusy]=useState(false);
 const refresh=useCallback(async()=>{if(!enabled||busy)return;setBusy(true);try{setEvents(await readWatchV3Diagnostics(memberId));}finally{setBusy(false);}},[enabled,busy,memberId]);
 if(!enabled)return null;
 return <View accessibilityLabel="Owner V3 request diagnostics" style={{marginTop:spacing.sm,padding:spacing.md,borderRadius:14,borderWidth:1,borderColor:colors.controlBorder,backgroundColor:colors.onDark,gap:6}}>
  <Text style={{...typography.section,color:colors.ink}}>Watch Authorization Request · Development</Text>
  <Text style={{...typography.caption,color:colors.ink}}>This view is read-only. Diagnostics contain stage codes, route names, timestamps and HTTP status only.</Text>
  {events.length===0?<Text style={{...typography.caption,color:colors.muted}}>No client stages recorded.</Text>:events.slice(-12).reverse().map((event,index)=><Text key={`${event.timestamp}:${index}`} style={{...typography.caption,color:colors.ink}}>{new Date(event.timestamp).toISOString()} · {event.route} · {event.stage} · {event.code}{event.operation?` · ${event.operation}`:''}{event.validationCategory?` · ${event.validationCategory}`:''}{event.errorDomain?` · ${event.errorDomain} ${event.errorCode??''}`:''}{event.httpStatus?` · HTTP ${event.httpStatus}`:''}</Text>)}
  <Pressable accessibilityRole="button" accessibilityLabel="Refresh Watch authorization diagnostics" onPress={()=>void refresh()} disabled={busy} style={{minHeight:44,justifyContent:'center',alignSelf:'flex-start',paddingHorizontal:12,borderRadius:10,backgroundColor:colors.forest}}>
   <Text style={{...typography.caption,color:colors.onDark}}>{busy?'Reading diagnostics…':'Refresh diagnostics'}</Text>
  </Pressable>
 </View>;
}
