import React,{createContext,useContext,useMemo,useState} from 'react';
import {Pressable,ScrollView,Text,View,useWindowDimensions} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import type {CourseGroupPresentation} from '../canonical/src/components/CourseGroupDemo';
import {SoulGolfCourseMap} from './SoulGolfCourseMap';
import {fromExistingFictionalHole} from './demoPresentation';
import {colors} from '../../design/tokens';

export const DemoMapActions=createContext<{onBack:()=>void;onSource:()=>void;onEnd?:()=>void;watchStatus:string}>({onBack(){},onSource(){},watchStatus:''});
export function ExistingDemoMap(model:CourseGroupPresentation){
  const {onBack,onSource,onEnd,watchStatus}=useContext(DemoMapActions);
  const [panel,setPanel]=useState<'options'|'tools'|null>(null);const window=useWindowDimensions();
  const expired=model.now>=model.expiresAt;
  const input=useMemo(()=>fromExistingFictionalHole(model.courseId,model.hole,0,expired?0:model.expiresAt),[model.courseId,model.hole,expired,model.expiresAt]);
  const width=Math.max(240,window.width-48),height=Math.max(360,window.height-(window.height>700?172:104));
  const action=(label:string,fn:()=>void)=><Pressable accessibilityRole="button" onPress={fn} style={{minHeight:44,padding:10,justifyContent:'center',borderBottomWidth:1,borderBottomColor:colors.line}}><Text style={{fontSize:14,lineHeight:21,color:colors.teal}}>{label}</Text></Pressable>;
  return <View testID="existing-demo-premium-map" style={{flex:1,alignItems:'center'}}>
    <SoulGolfCourseMap key={model.courseId+':'+model.hole.number+':'+model.teeName} input={input} courseName={model.courseName} hole={model.hole.number} holes={model.holeNumbers} width={width} height={height}
      facts={{source:'offline-design-fixture',par:model.hole.par,scorecardYards:model.hole.teeYardages?.[model.teeName]}} teeName={model.teeName}
      onHole={model.onHole} onBack={onBack} backLabel="Back to SoulGolf Clubhouse" onBag={model.onBag} onOptions={()=>setPanel('options')} onTools={()=>setPanel('tools')}/>
    {panel&&<View style={{position:'absolute',inset:0,backgroundColor:'#F7F8F5',borderRadius:16,padding:12}}>
      <Pressable accessibilityRole="button" accessibilityLabel="Close round panel" onPress={()=>setPanel(null)} style={{minHeight:44,flexDirection:'row',alignItems:'center',gap:12}}><Ionicons name="chevron-back" size={20} color={colors.teal}/><Text style={{fontSize:18,fontWeight:'600',color:colors.ink}}>{panel==='options'?'Course & tee':'Round tools'}</Text></Pressable>
      <ScrollView contentContainerStyle={{gap:10,paddingBottom:24}}>
        {panel==='options'?<><Text style={{fontSize:11,color:colors.muted}}>DEMO · FICTIONAL COURSES</Text>{model.courseChoices.map(c=><View key={String(c.id)}>{action(c.name,()=>{model.onCourse(c.id);setPanel(null);})}</View>)}<Text style={{fontSize:11,color:colors.muted}}>TEE</Text>{model.teeChoices.map(t=><View key={String(t.id)}>{action(t.name,()=>{model.onTee(t.id);setPanel(null);})}</View>)}{action('Otterkill OSM preview · not STRACKA imagery',onSource)}</>:<>
          <Text testID="golf-watch-round-status" accessibilityLiveRegion="polite" style={{fontSize:12,lineHeight:18,color:colors.muted}}>{watchStatus}</Text>
          {action('My Golf Bag',model.onBag)}
          {onEnd&&action('End fictional round',onEnd)}
          {model.tools}
        </>}
      </ScrollView>
    </View>}
  </View>;
}
