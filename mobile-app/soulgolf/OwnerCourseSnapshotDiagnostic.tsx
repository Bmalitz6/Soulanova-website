import React,{useRef,useState} from 'react';
import {Pressable,Text,View} from 'react-native';
import {colors,spacing,typography} from '../design/tokens';
import {validateOwnerCourseSnapshot,type OwnerCourseSnapshotResult} from './ownerCourseSnapshotValidation';

export function OwnerCourseSnapshotDiagnostic({enabled,memberId,courseId,teeId,verifySession}:{enabled:boolean;memberId:string;courseId:string|null;teeId:string|null;verifySession:()=>Promise<void>}){
 const [busy,setBusy]=useState(false),[result,setResult]=useState<OwnerCourseSnapshotResult|null>(null),inFlight=useRef(false);
 if(!enabled)return null;
 const available=!!courseId&&!!teeId;
 const run=async()=>{if(inFlight.current||!available)return;inFlight.current=true;setBusy(true);try{await verifySession();setResult(await validateOwnerCourseSnapshot({memberId,courseId,teeId}));await verifySession();}catch{setResult({validated:false,failureStage:'authenticated-member-session-unavailable'});}finally{inFlight.current=false;setBusy(false);}};
 return <View accessibilityLabel="Owner local course snapshot validation" style={{marginTop:spacing.sm,padding:spacing.md,borderRadius:14,borderWidth:1,borderColor:colors.controlBorder,backgroundColor:colors.onDark,gap:6}}>
  <Text style={{...typography.section,color:colors.ink}}>Validate Course Snapshot · Development</Text>
  <Text style={{...typography.caption,color:colors.ink}}>Local encrypted-cache validation only. This does not renew a profile, contact an authorization service, request provider data, or send anything to Apple Watch.</Text>
  {!available&&<Text style={{...typography.caption,color:colors.muted}}>Open the existing Stony Ford round first to select its course and tee.</Text>}
  {available&&<Text style={{...typography.caption,color:colors.ink}}>Selected round identity: course {courseId} · tee {teeId}</Text>}
  {result&&<>
   <Text accessibilityLiveRegion="polite" style={{...typography.caption,color:result.validated?colors.forest:colors.error}}>{result.validated?'Snapshot validation passed':result.reportAvailable?'Snapshot validation failed; structural report available':'Snapshot validation failed'}{result.failureStage?` · ${result.failureStage}`:''}</Text>
   {!result.reportAvailable&&<Text style={{...typography.caption,color:colors.muted}}>Cache structure could not be inspected because the trusted encrypted-cache read did not complete.</Text>}
   {result.reportAvailable&&result.courseIdentity&&<>
    <Text style={{...typography.caption,color:colors.ink}}>Course: {result.courseIdentity.name} · {result.courseIdentity.publicCourseId} · course {result.courseIdentity.courseId}</Text>
    <Text style={{...typography.caption,color:colors.ink}}>Selected tee IDs: {result.selectedTeeIds?.join(', ')}{result.selectedTeeNames?.length?` · ${result.selectedTeeNames.join(', ')}`:''}</Text>
    <Text style={{...typography.caption,color:colors.ink}}>Cache SHA-256: {result.normalizedCacheSHA256?.slice(0,16)??'unavailable'}… · signed permission/acquisition/access hashes verified during restore</Text>
    <Text style={{...typography.caption,color:colors.ink}}>Round tee is selected front: {result.roundTeeMatchesFront?'yes':'NO'} · current tee belongs to pair: {result.currentTeeBelongsToPair?'yes':'NO'}</Text>
    <Text style={{...typography.caption,color:colors.ink}}>Root rows: {result.rootHoleCount} · ordered unique IDs: {result.rootCanonicalOrderAndUniqueIdsValid?'yes':'NO'} · front/back rows: {result.frontCardRowCount}/{result.backCardRowCount}</Text>
    <Text style={{...typography.caption,color:colors.ink}}>Front/back canonical coverage: {result.frontCanonicalCoverageValid?'yes':'NO'}/{result.backCanonicalCoverageValid?'yes':'NO'} · IDs disjoint: {result.pairHoleIdsDisjoint?'yes':'NO'} · all 18 match root: {result.associationMatchesRootAtEveryHole?'yes':'NO'} · joined IDs unique: {result.joinedHoleIdsUnique?'yes':'NO'}</Text>
    <Text style={{...typography.caption,color:colors.ink}}>Cache holes: {result.holeCount} · cached geometry: {result.geometryAvailability==='available-in-cache'?`${result.geometryHoleCount} holes`:'not present'}</Text>
    {result.holes?.map(h=>{
      const id=(v:string|null)=>v??'—';
      const src=(v:number|string|null)=>v===null?'—':String(v);
      const mismatch=h.mismatches.length?` · MISMATCH: ${h.mismatches.join(', ')}`:'';
      return <Text key={h.canonicalHoleNumber} style={{...typography.caption,color:h.mismatches.length?colors.error:colors.ink}}>
        {String(h.canonicalHoleNumber).padStart(2,'0')} root {id(h.rootHoleId)} · front {h.frontAssociationExpected?h.frontHoleIds.map(id).join('/')||'—':'—'} (src {h.frontAssociationExpected?`${src(h.frontSourceHoleNumber)}/${src(h.frontSourceAltHoleNumber)}`:'n/a'}) · back {h.backAssociationExpected?h.backHoleIds.map(id).join('/')||'—':'—'} (src {h.backAssociationExpected?`${src(h.backSourceHoleNumber)}/${src(h.backSourceAltHoleNumber)}`:'n/a'}){mismatch}
      </Text>;
    })}
    <Text style={{...typography.caption,color:colors.ink}}>Stored front-card rows (cache order):</Text>
    {result.frontCardRows?.map(r=><Text key={`front-${r.rowIndex}`} style={{...typography.caption,color:colors.muted}}>
      F[{r.rowIndex}] canonical {r.canonicalHoleNumber??'—'} · id {r.holeId??'—'} ({r.holeIdJSONType}) · source {r.sourceHoleNumber??'—'}/{r.sourceAltHoleNumber??'—'}
    </Text>)}
    <Text style={{...typography.caption,color:colors.ink}}>Stored back-card rows (cache order):</Text>
    {result.backCardRows?.map(r=><Text key={`back-${r.rowIndex}`} style={{...typography.caption,color:colors.muted}}>
      B[{r.rowIndex}] canonical {r.canonicalHoleNumber??'—'} · id {r.holeId??'—'} ({r.holeIdJSONType}) · source {r.sourceHoleNumber??'—'}/{r.sourceAltHoleNumber??'—'}
    </Text>)}
    <Text style={{...typography.caption,color:colors.ink}}>Matching tee-card candidates: front {result.frontTeeCardCandidates?.map(c=>`${c.courseId??'—'}/${c.teeId??'—'} (${c.rowCount} rows)`).join('; ')||'none'} · back {result.backTeeCardCandidates?.map(c=>`${c.courseId??'—'}/${c.teeId??'—'} (${c.rowCount} rows)`).join('; ')||'none'}</Text>
    <Text style={{...typography.caption,color:colors.muted}}>Owner-only diagnostic stays in this screen session; it is not uploaded or written to the cache.</Text>
   </>}
  </>}
  <Pressable accessibilityRole="button" accessibilityLabel="Validate Course Snapshot" onPress={()=>void run()} disabled={busy||!available} style={{minHeight:44,justifyContent:'center',alignSelf:'flex-start',paddingHorizontal:12,borderRadius:10,backgroundColor:busy||!available?colors.muted:colors.forest}}>
   <Text style={{...typography.caption,color:colors.onDark}}>{busy?'Validating local cache…':'Validate Course Snapshot'}</Text>
  </Pressable>
 </View>;
}
