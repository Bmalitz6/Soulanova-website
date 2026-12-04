import React, {useMemo, useState} from 'react';
import {Modal, Pressable, SafeAreaView, StyleSheet, Text, TouchableOpacity, View, type StyleProp, type ViewStyle} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import * as Application from 'expo-application';
import Constants from 'expo-constants';

type EmbeddedBuildMetadata={environment?:string|null;sourceCommit?:string|null;buildDate?:string|null};
type Props={programName:string;style?:StyleProp<ViewStyle>};

function metadataValue(value:string|null|undefined){return value?.trim()||'Unavailable in this build';}

function formatBuildDate(value:string|null|undefined){
  if(!value)return 'Unavailable in this build';
  const date=new Date(value);
  return Number.isFinite(date.getTime())
    ?new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short',timeZoneName:'short'}).format(date)
    :'Unavailable in this build';
}

export function PlatformBuildInfoButton({programName,style}:Props){
  const [visible,setVisible]=useState(false);
  const metadata=useMemo(()=>{
    const extra=Constants.expoConfig?.extra as {soulanovaBuildMetadata?:EmbeddedBuildMetadata}|undefined;
    const build=extra?.soulanovaBuildMetadata;
    return [
      ['Program',programName],
      ['App version',metadataValue(Application.nativeApplicationVersion)],
      ['Installed build',metadataValue(Application.nativeBuildVersion)],
      ['Environment',metadataValue(build?.environment)],
      ['Source commit',metadataValue(build?.sourceCommit)],
      ['Build date',formatBuildDate(build?.buildDate)],
    ] as const;
  },[programName]);

  return <>
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={`About ${programName}; show installed build information`}
      accessibilityHint="Shows the installed version, build, environment, source revision and build date"
      onPress={()=>setVisible(true)}
      style={[styles.infoButton,style]}
      hitSlop={4}
    >
      <Ionicons name="information-circle-outline" size={22} color="#086B63"/>
    </TouchableOpacity>
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={()=>setVisible(false)}>
      <View style={styles.modalRoot}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close build information" onPress={()=>setVisible(false)} style={styles.backdrop}/>
        <SafeAreaView style={styles.modalSafe}>
          <View accessibilityViewIsModal style={styles.card}>
            <View style={styles.headingRow}>
              <View style={styles.headingCopy}>
                <Text accessibilityRole="header" style={styles.title}>About {programName}</Text>
                <Text style={styles.subtitle}>Installed Soulanova build details</Text>
              </View>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close build information" onPress={()=>setVisible(false)} style={styles.closeButton}>
                <Ionicons name="close" size={21} color="#173238"/>
              </TouchableOpacity>
            </View>
            <View style={styles.rows}>
              {metadata.map(([label,value])=><View key={label} style={styles.row}>
                <Text style={styles.label}>{label}</Text>
                <Text selectable style={styles.value}>{value}</Text>
              </View>)}
            </View>
          </View>
        </SafeAreaView>
      </View>
    </Modal>
  </>;
}

export function ProgramBuildInfoLayer({programName,children}:{programName:string;children:React.ReactNode}){
  return <View style={styles.screen}>
    {children}
    <View pointerEvents="box-none" style={styles.overlay}>
      <SafeAreaView pointerEvents="box-none" style={styles.overlaySafe}>
        <PlatformBuildInfoButton programName={programName}/>
      </SafeAreaView>
    </View>
  </View>;
}

const styles=StyleSheet.create({
  infoButton:{width:42,height:42,borderRadius:21,alignItems:'center',justifyContent:'center',backgroundColor:'#FFFFFF',borderWidth:1,borderColor:'#DDE8E1'},
  screen:{flex:1},
  overlay:{...StyleSheet.absoluteFill,zIndex:1000},
  overlaySafe:{flex:1,width:'100%',alignItems:'flex-end',paddingHorizontal:12},
  modalRoot:{flex:1,justifyContent:'center',padding:20,backgroundColor:'rgba(14,35,30,0.38)'},
  backdrop:{...StyleSheet.absoluteFill},
  modalSafe:{width:'100%',maxWidth:520,alignSelf:'center'},
  card:{backgroundColor:'#FFFDF8',borderRadius:22,borderWidth:1,borderColor:'#E1D3AF',padding:20,shadowColor:'#102E29',shadowOpacity:0.18,shadowRadius:18,elevation:8},
  headingRow:{flexDirection:'row',alignItems:'flex-start',gap:12},
  headingCopy:{flex:1},
  title:{fontSize:22,lineHeight:28,fontWeight:'800',color:'#173238'},
  subtitle:{fontSize:13,lineHeight:19,color:'#64776F',marginTop:3},
  closeButton:{width:40,height:40,borderRadius:20,alignItems:'center',justifyContent:'center',backgroundColor:'#EAF1E8'},
  rows:{marginTop:15,borderTopWidth:1,borderTopColor:'#E7E2D5'},
  row:{paddingVertical:11,borderBottomWidth:1,borderBottomColor:'#E7E2D5',gap:4},
  label:{fontSize:11,fontWeight:'800',letterSpacing:0.5,color:'#587067',textTransform:'uppercase'},
  value:{fontSize:14,lineHeight:20,color:'#173238',fontVariant:['tabular-nums']},
});
