import React,{useMemo}from'react';
import{Text,View}from'react-native';
import type{DeliveredGroup}from'./realCourseOutline';
import{geometryCoverage,geometryKinds}from'./geometryCoverage';
export function GeometryCoverageSummary({group}:{group:DeliveredGroup}){
 const v=useMemo(()=>geometryCoverage(group),[group]);const label={'geometry-available':'Source geometry available','scorecard-only':'Scorecard-only · no GPS records received','renderer-limited':'Source paths received · renderer limit reached','geometry-unavailable':'Course received · no usable source geometry'}[v.classification];
 return<View accessibilityLabel="Received geometry coverage" style={{gap:4,padding:10,borderRadius:12,backgroundColor:'#EAF1EB'}}>
  <Text accessibilityRole="header" style={{fontWeight:'700',color:'#173D35'}}>{group.sourceClass==='SCHEMA_FIXTURE'?'SCHEMA TEST · ':''}{label}</Text>
  <Text>{v.renderableHoles}/{v.uniqueHoles} unique holes renderable · {v.mappedHoles} with accepted paths · {v.coordinates} coordinates</Text>
  <Text>Accepted paths: {geometryKinds.map(k=>k+': '+v.pathsByKind[k]).join(' · ')}</Text>
  <Text>{v.source?'GPS array: '+v.source.gpsItemsState+' · records '+v.source.gpsRecords+' · unsupported '+v.source.unsupportedRecords+' · empty paths '+v.source.emptyPaths:'Source GPS record counts not recorded.'}</Text>
  {v.source&&<Text>GPS records: {geometryKinds.map(k=>k+': '+v.source!.recordsByKind[k]).join(' · ')}</Text>}
  <Text>RAM window ends {new Date(group.expiresAt).toLocaleTimeString()}. Backgrounding clears course data.</Text>
  <Text style={{fontSize:12}}>Counts are source records and coordinate paths, not inferred physical features. No aerial imagery or live GPS measurement.</Text>
 </View>;
}
