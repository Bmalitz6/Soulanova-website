import React,{useEffect,useMemo,useRef,useState} from 'react';
import {Text,View,type GestureResponderEvent} from 'react-native';
import Svg,{Circle,Polyline} from 'react-native-svg';
import {golfPremium as premium} from './premiumTheme';

export type HoleTrackPoint=readonly [number,number];
type Pixel={x:number;y:number};
export type ShotTrackReading={target:HoleTrackPoint;remainingYards?:number};

export function normalizeHoleTrack(path:readonly Pixel[],width:number,height:number):HoleTrackPoint[]{
 return path.map(({x,y})=>[x/width,y/height]);
}
const clamp=(fraction:number)=>Math.min(1,Math.max(0,fraction));

export function HoleShotTrack({points,width,height,yards,drawLine=true,approximate=false,onTarget,onReading}:{
 points:readonly HoleTrackPoint[];width:number;height:number;yards?:number;
 drawLine?:boolean;approximate?:boolean;onTarget?:(pixel:Pixel)=>void;onReading?:(reading:ShotTrackReading)=>void;
}){
 const [progress,setProgress]=useState(.5);
 const [watchProgress,setWatchProgress]=useState(.5);
 const pendingProgress=useRef(.5);
 const track=useMemo(()=>{
  const path=points.map(([x,y])=>({x:x*width,y:y*height}));
  let length=0;
  const segments:{start:Pixel;dx:number;dy:number;span:number;offset:number}[]=[];
  for(let index=1;index<path.length;index++){
   const start=path[index-1],end=path[index],dx=end.x-start.x,dy=end.y-start.y,span=Math.hypot(dx,dy);
   if(!Number.isFinite(span)||span<=0)continue;
   segments.push({start,dx,dy,span,offset:length});
   length+=span;
  }
  return {path,segments,length};
 },[points,width,height]);
 const locate=(fraction:number)=>{
  const distance=clamp(fraction)*track.length;
  const segment=track.segments.find(item=>item.offset+item.span>=distance)??track.segments[track.segments.length-1];
  const ratio=clamp((distance-segment.offset)/segment.span);
  return {x:segment.start.x+segment.dx*ratio,y:segment.start.y+segment.dy*ratio};
 };
 const move=(fraction:number,sendReading=false)=>{
  const bounded=clamp(fraction);
  pendingProgress.current=bounded;
  setProgress(bounded);
  if(sendReading&&onReading)setWatchProgress(bounded);
  onTarget?.(locate(bounded));
 };
 const update=({nativeEvent:{locationX:x,locationY:y}}:GestureResponderEvent)=>{
  if(!Number.isFinite(x)||!Number.isFinite(y))return;
  let nearest=Infinity,position=progress;
  for(const segment of track.segments){
   const px=x-segment.start.x,py=y-segment.start.y;
   const ratio=clamp((px*segment.dx+py*segment.dy)/segment.span**2);
   const gap=Math.hypot(px-segment.dx*ratio,py-segment.dy*ratio);
   if(gap<nearest){
    nearest=gap;
    position=(segment.offset+segment.span*ratio)/track.length;
   }
  }
  move(position);
 };
 const ball=track.length?locate(progress):undefined;
 const remaining=yards===undefined?undefined:Math.round((1-progress)*yards);
 const reportedBall=onReading&&track.length?locate(watchProgress):undefined;
 const targetX=reportedBall&&reportedBall.x/width,targetY=reportedBall&&reportedBall.y/height;
 const watchRemaining=yards===undefined?undefined:Math.round((1-watchProgress)*yards);
 useEffect(()=>{
  if(targetX!==undefined&&targetY!==undefined)onReading?.({target:[targetX,targetY],remainingYards:watchRemaining});
 },[onReading,targetX,targetY,watchRemaining]);
 if(!ball)return null;
 const first=track.path[0],last=track.path[track.path.length-1];
 const label=remaining===undefined?undefined:(approximate?'≈':'')+remaining+' yd left';
 const polyline=track.path.map(point=>point.x+','+point.y).join(' ');
 const labelWidth=81;
 const labelLeft=ball.x+16+labelWidth<=width?ball.x+16:Math.max(0,ball.x-labelWidth-16);

 return <View testID="hole-shot-track" accessible accessibilityRole="adjustable" accessibilityLabel="Shot target ball"
  accessibilityHint="Move along the hole route" accessibilityValue={{min:0,max:100,now:Math.round(progress*100),text:label}}
  accessibilityActions={[{name:'increment'},{name:'decrement'}]}
  onAccessibilityAction={event=>move(progress+(event.nativeEvent.actionName==='increment'?.05:-.05),true)}
  onStartShouldSetResponder={()=>true} onResponderTerminationRequest={()=>false}
  onResponderGrant={update} onResponderMove={update}
  onResponderRelease={()=>{if(onReading)setWatchProgress(pendingProgress.current);}}
  style={{position:'absolute',top:0,left:0,width,height}}>
  <View pointerEvents="none">
   <Svg width={width} height={height}>
    {drawLine&&<>
     <Polyline points={polyline} fill="none" stroke="#16392F" strokeWidth={4}/>
     <Polyline points={polyline} fill="none" stroke="#FFFDF4" strokeWidth={1.7}/>
     <Circle cx={first.x} cy={first.y} r={4} fill="#F8F5ED" stroke="#16392F" strokeWidth={1.5}/>
     <Circle cx={last.x} cy={last.y} r={5} fill="#C5A568" stroke="#16392F" strokeWidth={1.5}/>
    </>}
    <Circle cx={ball.x} cy={ball.y} r={10} fill="#F8F5ED" stroke="#C5A568" strokeWidth={2}/>
    <Circle cx={ball.x} cy={ball.y} r={2.3} fill="#123D32"/>
   </Svg>
   {label&&<Text maxFontSizeMultiplier={1.25} numberOfLines={1} style={{position:'absolute',
    top:Math.max(0,Math.min(height-21,ball.y-10)),left:labelLeft,width:labelWidth,borderRadius:6,
    textAlign:'center',paddingVertical:3,color:premium.surface,backgroundColor:'#17352CEE',
    fontSize:10,fontWeight:'700'}}>{label}</Text>}
  </View>
 </View>;
}
