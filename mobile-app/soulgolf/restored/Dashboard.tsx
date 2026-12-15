// Original b5bfe35 Dashboard. Import paths adapted; selected-round summary supplies no invented scores.
import type {PremiumRoundSummary} from '../premiumRoundSummary';
import React from'react';
import{Pressable,StyleSheet,Text,View}from'react-native';
import type{Round}from'../canonical/src/domain/types';
import{roundSummary}from'../canonical/src/domain/golf';
import{GolfIcon}from'../canonical/src/components/GolfGraphics';
import{CountryClubHero,PhotoFeature}from'../canonical/src/components/Premium';
import{palette as c}from'../canonical/src/theme/tokens';
import{premiumImages}from'../canonical/src/theme/assets';
export type DashboardProps={onNearby?:()=>void;activeSelection?:PremiumRoundSummary|null;draft:Round|null;history:Round[];roundHistorySummary?:string;ready:boolean;onResume:()=>void;onNewRound:()=>void;onScorecard:()=>void;onBag:()=>void;onHistory:()=>void;onStats:()=>void;onMaps:()=>void;onTeeTimes?:()=>void;onFavorites?:()=>void};
export function Dashboard({activeSelection,draft,ready,onResume,onNewRound,onScorecard,onBag,onHistory,onStats,onTeeTimes,onFavorites,roundHistorySummary}:DashboardProps){
 const summary=draft?roundSummary(draft.scores):null;
 return <View testID="dashboard" style={{gap:10}}><CountryClubHero/>
 {draft?<View testID="active-round" style={d.active}><View style={d.row}><View style={{flex:1}}><Text style={d.eyebrow}>ACTIVE ROUND{draft.demo?' · DEMO':''}</Text><Text numberOfLines={2} style={d.course}>{draft.courseName}</Text></View><GolfIcon kind="flag" size={23}/></View><View accessibilityRole="progressbar" accessibilityLabel="Round progress" accessibilityValue={{min:0,max:draft.scores.length,now:summary!.played}} style={d.track}><View style={{height:4,width:`${summary!.played/draft.scores.length*100}%`,backgroundColor:c.gold,borderRadius:2}}/></View><View style={d.row}><Text style={d.meta}>{summary!.played}/{draft.scores.length} holes · {summary!.played?`${summary!.strokes} strokes`:'Not scored'}</Text><Pressable testID="resume-round" accessibilityRole="button" accessibilityLabel="Resume Round" disabled={!ready} onPress={onResume} style={d.resume}><Text style={{color:'white',fontSize:13,fontWeight:'700'}}>Resume Round →</Text></Pressable></View></View>:activeSelection?<View testID="active-round" style={d.active}><View style={d.row}><View style={{flex:1}}><Text style={d.eyebrow}>ACTIVE ROUND · {activeSelection.source}</Text><Text numberOfLines={2} style={d.course}>{activeSelection.courseName}</Text></View><GolfIcon kind="flag" size={23}/></View><View style={d.row}><Text style={d.meta}>Hole {activeSelection.hole}{activeSelection.par!==null?' · Par '+activeSelection.par:''} · No score recorded</Text><Pressable testID="resume-round" accessibilityRole="button" accessibilityLabel="Resume Round" disabled={!ready} onPress={onResume} style={d.resume}><Text style={{color:'white',fontSize:13,fontWeight:'700'}}>Resume Round →</Text></Pressable></View></View>:<View testID="no-active-round" style={d.empty}><GolfIcon kind="flag" size={21}/><Text style={{flex:1,color:c.forest,fontSize:13}}>Your next round starts here.</Text></View>}
 {onFavorites&&<Pressable testID="dashboard-favorites" accessibilityRole="button" disabled={!ready}
   onPress={onFavorites} style={d.favorites}><Text style={d.favoritesText}>☆  Favorites</Text></Pressable>}
 <Text style={d.eyebrow}>PLAY · PLAN · REFLECT</Text>
 <View style={d.grid}>
 <PhotoFeature label="New Round" image={premiumImages.tee} onPress={onNewRound} disabled={!ready} testID="dashboard-new-round"/>
 {onTeeTimes&&<PhotoFeature label="Find Tee Times" image={premiumImages.hero} onPress={onTeeTimes} testID="dashboard-tee-times" disabled={!ready}/>}
 <PhotoFeature label="Scorecard" image={premiumImages.scorecard} onPress={onScorecard} disabled={!ready} testID="dashboard-scorecard"/>
 <PhotoFeature label="My Golf Bag" image={premiumImages.bag} onPress={onBag} disabled={!ready} testID="dashboard-my-golf-bag"/>
 <PhotoFeature label="Round History" image={premiumImages.fairway} onPress={onHistory} disabled={!ready} testID="dashboard-round-history"/>
 <PhotoFeature label="Statistics" chart image={premiumImages.fairway} onPress={onStats} disabled={!ready} testID="dashboard-statistics"/>
 </View>

 <Text style={d.footer}>Soulanova · Your Active-Lifestyle Platform</Text><Text testID="dashboard-round-history-summary" accessibilityLiveRegion="polite" style={d.footer}>{roundHistorySummary??'Your saved rounds and scores are available in Round History.'}</Text>
 </View>;
}
const d=StyleSheet.create({active:{backgroundColor:'#FFFFFF',borderRadius:13,borderWidth:1,borderColor:c.line,borderTopWidth:2,borderTopColor:c.gold,padding:11,gap:7},row:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10},eyebrow:{fontSize:10,fontWeight:'700',letterSpacing:1,color:c.muted},course:{fontSize:16,lineHeight:21,fontWeight:'600',color:c.forest},meta:{fontSize:11,lineHeight:16,color:c.muted,flexShrink:1},track:{height:4,backgroundColor:c.forest,borderRadius:2},resume:{minHeight:44,paddingHorizontal:12,backgroundColor:c.forest,borderRadius:9,alignItems:'center',justifyContent:'center'},empty:{minHeight:48,padding:10,borderRadius:11,backgroundColor:'#E6EBDF',flexDirection:'row',alignItems:'center',gap:9},favorites:{minHeight:44,backgroundColor:'#FFFFFF',borderWidth:1,borderColor:c.gold,borderRadius:11,paddingHorizontal:12,justifyContent:'center'},favoritesText:{color:c.forest,fontSize:14,fontWeight:'700'},grid:{flexDirection:'row',flexWrap:'wrap',gap:8},maps:{minHeight:88,backgroundColor:'#FFFFFF',borderRadius:12,borderWidth:1,borderColor:c.gold,padding:8,flexDirection:'row',alignItems:'center',gap:12},footer:{fontSize:10,lineHeight:14,color:c.muted,textAlign:'center'}});
