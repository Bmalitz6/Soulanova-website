import React, {createContext, useContext, useMemo, useState} from 'react';
import {Modal, Pressable, SafeAreaView, StyleSheet, Text, TouchableOpacity, View, type StyleProp, type ViewStyle} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import * as Application from 'expo-application';
import Constants from 'expo-constants';
import {formatBuildDate} from './buildInfoDate.mjs';
import SupportCenterScreen from './SupportCenterScreen';

type EmbeddedBuildMetadata={environment?:string|null;sourceCommit?:string|null;buildDate?:string|null};
type Props={programName:string;style?:StyleProp<ViewStyle>};

function metadataValue(value:unknown){
  if(typeof value==='number'&&Number.isFinite(value))return String(value);
  const label=typeof value==='string'?value.trim():'';
  return label||'Unavailable in this build';
}

export function PlatformBuildInfoButton({programName,style}:Props){
  const [visible,setVisible]=useState(false);
  const [showSupport,setShowSupport]=useState(false);
  const close=()=>{setVisible(false);setShowSupport(false);};
  const metadata=useMemo(()=>{
    if(!visible)return [];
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
  },[programName,visible]);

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
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={close}>
      {showSupport?<SafeAreaView style={styles.supportShell}><SupportCenterScreen programName={programName} onClose={close}/></SafeAreaView>:<View style={styles.modalRoot}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close build information" onPress={close} style={styles.backdrop}/>
        <SafeAreaView style={styles.modalSafe}>
          <View accessibilityViewIsModal style={styles.card}>
            <View style={styles.headingRow}>
              <View style={styles.headingCopy}>
                <Text accessibilityRole="header" style={styles.title}>About {programName}</Text>
                <Text style={styles.subtitle}>Installed Soulanova build details</Text>
              </View>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close build information" onPress={close} style={styles.closeButton}>
                <Ionicons name="close" size={21} color="#173238"/>
              </TouchableOpacity>
            </View>
            <View style={styles.rows}>
              {metadata.map(([label,value])=><View key={label} style={styles.row}>
                <Text style={styles.label}>{label}</Text>
                <Text selectable style={styles.value}>{value}</Text>
              </View>)}
            </View>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Help and Support" onPress={()=>setShowSupport(true)} style={styles.supportButton}>
              <Ionicons name="help-circle-outline" size={20} color="#FFFFFF"/><Text style={styles.supportButtonText}>Help &amp; Support</Text>
            </TouchableOpacity>
          </View>
        </SafeAreaView>
      </View>}
    </Modal>
  </>;
}

const ProgramNavigation = createContext<{programName:string; onHome:()=>void} | null>(null);

export function ProgramHeader({onBack, backLabel='Back'}:{onBack?:()=>void;backLabel?:string}){
  const navigation=useContext(ProgramNavigation);
  return <View style={styles.navigation}>
    {onBack?<Pressable accessibilityRole="button" accessibilityLabel={backLabel==='Back'?'Back':`Back to ${backLabel}`} onPress={onBack} style={styles.navBack}>
      <Ionicons name="arrow-back" size={18} color="#086B63"/>
      <Text style={styles.navText}>{backLabel}</Text>
    </Pressable>:<View style={styles.navBack}/>}
    {navigation&&<Pressable accessibilityRole="button" accessibilityLabel="Soulanova Home" onPress={navigation.onHome} style={styles.navHome}>
      <Text numberOfLines={1} adjustsFontSizeToFit style={styles.navWordmark}>SOULANOVA</Text>
    </Pressable>}
    {navigation&&<PlatformBuildInfoButton programName={navigation.programName}/>}
  </View>;
}

export function ProgramBuildInfoLayer({programName,children,onHome,onBack,inlineHeader=false}:{programName:string;children:React.ReactNode;onHome:()=>void;onBack?:()=>void;inlineHeader?:boolean}){
  return <ProgramNavigation.Provider value={{programName,onHome}}>
    {inlineHeader?<View style={styles.screen}>{children}</View>:
      <SafeAreaView style={styles.shell}><ProgramHeader onBack={onBack}/><View style={styles.screen}>{children}</View></SafeAreaView>}
  </ProgramNavigation.Provider>;
}

const styles=StyleSheet.create({
  infoButton:{width:42,height:42,borderRadius:21,alignItems:'center',justifyContent:'center',backgroundColor:'#FFFFFF',borderWidth:1,borderColor:'#DDE8E1'},
  screen:{flex:1},
  shell:{flex:1,backgroundColor:'#F7F5EE'},
  navigation:{flexDirection:'row',alignItems:'center',gap:6,minHeight:48},
  navBack:{flex:1,minHeight:44,flexDirection:'row',alignItems:'center',gap:5,paddingHorizontal:5},
  navHome:{flexShrink:1,minHeight:44,justifyContent:'center',paddingHorizontal:6},
  navText:{flexShrink:1,color:'#086B63',fontSize:14,fontWeight:'700'},
  navWordmark:{color:'#086B63',fontWeight:'800',letterSpacing:1,fontSize:13},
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
  supportShell:{flex:1,backgroundColor:'#F7F8F5'},
  supportButton:{marginTop:14,minHeight:44,borderRadius:10,backgroundColor:'#123C35',flexDirection:'row',alignItems:'center',justifyContent:'center',gap:8},
  supportButtonText:{color:'white',fontWeight:'700',fontSize:14},
});
