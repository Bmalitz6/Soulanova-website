import React from 'react';
import {Pressable, StyleSheet, Text, View} from 'react-native';
import {Ionicons} from '@expo/vector-icons';

type Control = {
  label: string;
  icon: React.ComponentProps<typeof Ionicons>['name'];
  onPress: () => void;
  disabled?: boolean;
};

export function PlaybackControl({label, icon, onPress, disabled, primary}: Control & {primary?: boolean}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label}
    accessibilityState={{disabled: !!disabled}} disabled={disabled} onPress={onPress}
    style={[styles.control, primary && styles.primary, disabled && styles.disabled]}>
    <Ionicons name={icon} size={primary ? 23 : 19} color={primary ? '#fff' : '#173e30'}/>
  </Pressable>;
}

export function ProgramPlaybackControls({playing, onToggle, previous, next, onSeek, audio, onFullScreen, disabled}: {
  playing: boolean;
  onToggle: () => void;
  previous?: {onPress: () => void; disabled?: boolean};
  next?: {onPress: () => void; disabled?: boolean};
  onSeek?: (seconds: number) => void;
  audio?: {label: string; muted: boolean; volume: number; toggle: () => void; setVolume: (value: number) => void};
  onFullScreen?: () => void;
  disabled?: boolean;
}) {
  return <>
    <View style={styles.primaryRow}>
      {previous && <PlaybackControl label="Previous movement" icon="play-skip-back" onPress={previous.onPress} disabled={disabled || previous.disabled}/>}
      <PlaybackControl label={playing ? 'Pause workout' : 'Start or resume'} icon={playing ? 'pause' : 'play'} onPress={onToggle} primary disabled={disabled}/>
      {next && <PlaybackControl label="Next movement" icon="play-skip-forward" onPress={next.onPress} disabled={disabled || next.disabled}/>}
    </View>
    <View style={styles.secondaryRow}>
      {onSeek && <>
        <PlaybackControl label="Back 15 seconds" icon="play-back" onPress={()=>onSeek(-15)} disabled={disabled}/>
        <PlaybackControl label="Forward 15 seconds" icon="play-forward" onPress={()=>onSeek(15)} disabled={disabled}/>
      </>}
      {audio && <>
        <PlaybackControl label={`Toggle ${audio.label}`} icon={audio.muted ? 'volume-mute' : 'volume-high'} onPress={audio.toggle}/>
        <Text accessibilityLabel={`${audio.label} volume ${Math.round(audio.volume*100)} percent`} style={styles.volume}>{Math.round(audio.volume*100)}%</Text>
        <PlaybackControl label={`Lower ${audio.label} volume`} icon="volume-low" onPress={()=>audio.setVolume(Math.max(0,audio.volume-.1))}/>
        <PlaybackControl label={`Raise ${audio.label} volume`} icon="volume-high" onPress={()=>audio.setVolume(Math.min(1,audio.volume+.1))}/>
      </>}
      {onFullScreen && <PlaybackControl label="Full screen" icon="expand" onPress={onFullScreen} disabled={disabled}/>}
    </View>
  </>;
}

const styles = StyleSheet.create({
  primaryRow:{flexDirection:'row',alignItems:'center',justifyContent:'center',gap:14,paddingTop:1},
  secondaryRow:{flexDirection:'row',flexWrap:'wrap',alignItems:'center',justifyContent:'center',gap:6,paddingVertical:3},
  control:{width:44,height:44,borderWidth:1,borderColor:'#d9d2c3',backgroundColor:'#fff',borderRadius:13,alignItems:'center',justifyContent:'center'},
  primary:{width:50,height:46,backgroundColor:'#173e30',borderColor:'#173e30'},
  disabled:{opacity:.45},
  volume:{color:'#52685d',fontSize:11},
});

function clock(seconds: number) {
  const time = Math.max(0, Math.floor(seconds || 0));
  return `${Math.floor(time / 60)}:${String(time % 60).padStart(2, '0')}`;
}

export function PlaybackProgress({current, upcoming, elapsed, total, label='NOW PLAYING'}:{
  current:string;upcoming?:string|null;elapsed:number;total:number;label?:string;
}){
  const percent=total>0?Math.max(0,Math.min(100,elapsed/total*100)):0;
  return <>
    <View style={progressStyles.card}>
      <View style={progressStyles.row}>
        <View style={progressStyles.copy}>
          <Text style={progressStyles.label}>{label}</Text>
          <Text accessibilityLiveRegion="polite" style={progressStyles.title}>{current}</Text>
        </View>
        <Text numberOfLines={1} adjustsFontSizeToFit style={progressStyles.time}>{clock(elapsed)} <Text style={progressStyles.muted}>/ {clock(total)}</Text></Text>
      </View>
      {upcoming&&<View style={[progressStyles.row,progressStyles.next]}>
        <Text style={progressStyles.label}>UP NEXT</Text>
        <Text style={[progressStyles.copy,progressStyles.muted]}>{upcoming}</Text>
      </View>}
    </View>
    <View accessibilityRole="progressbar" accessibilityLabel="Session progress" accessibilityValue={{min:0,max:100,now:Math.round(percent)}} style={progressStyles.track}>
      <View style={[progressStyles.fill,{width:`${percent}%`}]}/>
    </View>
  </>;
}

const progressStyles=StyleSheet.create({
  card:{borderWidth:1,borderColor:'#E6DDCA',borderRadius:13,backgroundColor:'#fff',paddingHorizontal:11,paddingVertical:8,gap:5},
  row:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8},
  copy:{flex:1,minWidth:0},
  label:{fontSize:10,fontWeight:'800',letterSpacing:1,color:'#806C45'},
  title:{fontSize:17,fontWeight:'700',color:'#173E30'},
  time:{fontSize:14,fontWeight:'700',color:'#173E30',fontVariant:['tabular-nums'],maxWidth:'45%'},
  muted:{color:'#52685D'},
  next:{borderTopWidth:StyleSheet.hairlineWidth,borderTopColor:'#D8C79F',paddingTop:5},
  track:{height:4,backgroundColor:'#D9D2C3',borderRadius:3,overflow:'hidden',marginVertical:5},
  fill:{height:4,backgroundColor:'#173E30'},
});
