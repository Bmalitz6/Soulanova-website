import {localHoleStrokeIndex} from '../fieldRound';
import type {Hole} from '../canonical/src/domain/types';
import type {LocalCourseCard} from '../fieldRound';
import {FallbackScorecard,type ScorecardSelection} from './FallbackScorecard';
import {RoundStartButton,TeeBoxInstruction,TeeBoxPicker,TeeBoxesLoading,roundSetupStyle} from './TeeRoundControls';
import type {GeometryDiagnostic} from '../fairwaymapper/memberGeometry';
import {readNines} from '../courseCache/nines';
import {inspectTeeCoverage,teeCardLabel,type TeeCoverage} from '../presentation/teeCards';
import {HoleThumbnail as GeometryHoleThumbnail} from '../courseExplorer/courseExplorer';
import {canRenderPremiumHoleThumbnail} from '../courseExplorer/domain/holeArtwork';
import {directoryCourseGeometry,directoryHoleMap} from '../courseExplorer/adapters';
import React,{useCallback,useEffect,useState,useSyncExternalStore} from 'react';
import {FlatList,Image,Linking,Modal,NativeModules,Platform,Pressable,ScrollView,Text,UIManager,View,useWindowDimensions} from 'react-native';
import Constants from 'expo-constants';
import type {DiscoveryCourse} from '../canonical/src/domain/teeTimes/types';
import type {CourseMapSession} from '../memberCourses/flow';
import {colors,minimumTouch,radii,spacing,typography} from '../../design/tokens';
import {type OwnerExportLayout} from './ownerExportLayout';
import {CourseCardIllustration} from '../memberCourses/CourseCardIllustration';
import {GolfbertHoleThumbnail,type MappedHolePreview} from './GolfbertHoleThumbnail';
import {PremiumCourseThumbnail} from './PremiumCourseThumbnail';
import {PublicHoleSatellite} from './PublicHoleSatellite';
import {hasSatelliteMapView,satelliteAvailability} from './availability';
import {openGolfCourseId,useOpenGolfHoleDiagrams} from './openGolfHoleDiagrams';
import {isPuttingCourse,openGolfAttribution} from '../canonical/src/data/openGolf';
import type {ReviewedHoleThumbnails} from './reviewedHoleThumbnails';
import {PremiumGolfHeader} from './PremiumGolfHeader';
import {golfPremium} from './premiumTheme';
import {editorialFont} from '../canonical/src/components/ui';
const premium={...golfPremium,forest:'#123D32',ivory:'#F8F5ED',gold:'#C5A568',goldBorder:'#C5A56870'};
const none=()=>null,noop=()=>()=>{},ivory=premium.ivory;
export type FavoriteAction={saved:boolean;disabled:boolean;message:string;retry?:()=>void;toggle:()=>void};
export function CourseHoleList({favoriteAction,course,map,onBack,onHole,onOverview,onStartRound,confirmedSourceTee,onSourceTeeConfirmed,onManualScoring,onPlayFallback,alternateTees,alternateScorecard,mappedOptionsAvailable,allowFallbackWhileLoading,localTee,confirmedFallbackTeeName,onFallbackCard,memberId,loading=false,message='',layout=null,geometryDiagnostic,geometryAttemptId,golfbertThumbnails,reviewedThumbnails,onVisibleHoles,publicHoles,onPublicHoles}:{publicHoles?:readonly Hole[];onPublicHoles?:(holes:readonly Hole[])=>void;reviewedThumbnails?:ReviewedHoleThumbnails;golfbertThumbnails?:Readonly<Partial<Record<number,MappedHolePreview|null>>>;onVisibleHoles?:(holes:number[])=>void;favoriteAction?:FavoriteAction;alternateTees?:React.ReactNode;alternateScorecard?:(imageryOnly:boolean,retryScorecard?:()=>void)=>React.ReactNode;mappedOptionsAvailable?:boolean;allowFallbackWhileLoading?:boolean;localTee?:LocalCourseCard;confirmedFallbackTeeName?:string;onFallbackCard?:ScorecardSelection;confirmedSourceTee?:boolean;onSourceTeeConfirmed?:(courseId:string|number,teeId:string|number)=>void;memberId?:string;onPlayFallback?:(card:LocalCourseCard)=>void;onManualScoring?:()=>void;geometryDiagnostic?:GeometryDiagnostic;geometryAttemptId?:string;layout?:OwnerExportLayout|null;course:DiscoveryCourse;map:CourseMapSession|null;onBack:()=>void;onHole:(n:number)=>void;onOverview:()=>void;onStartRound?:()=>void;loading?:boolean;message?:string}){
 const {width}=useWindowDimensions();
 const puttingCourse=isPuttingCourse(course.name);
 const [visibleHoles,setVisibleHoles]=useState<{courseKey:string;numbers:number[]}>();
 const reportVisibleHoles=useCallback(({viewableItems}:{viewableItems:{item:number}[]})=>{
  const numbers=viewableItems.map(row=>row.item);
  setVisibleHoles(previous=>previous?.courseKey===course.key&&previous.numbers.join(',')===numbers.join(',')
    ?previous:{courseKey:course.key,numbers});
  onVisibleHoles?.(numbers);
 },[course.key,onVisibleHoles]);
 const miniWidth=Math.max(56,Math.min(76,Math.round(width*.19)));
 const miniHeight=Math.round(miniWidth*1.3);
 const current=useSyncExternalStore(map?.complete?.subscribe??noop,map?.complete?.read??none,none),[selector,setSelector]=useState(false),[teePicker,setTeePicker]=useState(false),[legal,setLegal]=useState(false);
 const displayedSource=current?.fetchedAt,displayedTee=current?.teeId;
 const [teeCoverage,setTeeCoverage]=useState<{map:CourseMapSession;source:number;values:readonly TeeCoverage[]}|null>(null);
 useEffect(()=>{let active=true;if(displayedSource!==undefined&&map?.complete){const source=map.complete;void Promise.resolve().then(()=>{if(active){const values=inspectTeeCoverage(source);if(active&&source.read()?.fetchedAt===displayedSource)setTeeCoverage({map,source:displayedSource,values});}});}return()=>{active=false;};},[map,displayedSource]);
 const coverage=teeCoverage?.map===map&&teeCoverage?.source===displayedSource?teeCoverage.values:[];
 const nines=readNines(current);
 const thumbnailCourse=directoryCourseGeometry(course,layout);
 const selectedPair=nines?.pairs?.find(p=>nines.fullTeeId===undefined&&p.frontTeeId===nines.selected.frontTeeId&&p.backTeeId===nines.selected.backTeeId),frontFacts=nines?.front.find(t=>t.id===nines.selected.frontTeeId),backFacts=nines?.back.find(t=>t.id===nines.selected.backTeeId);
 useEffect(()=>{if(map&&displayedSource!==undefined)map.recordEvent?.({stage:'display',reason:'none'});},[map,displayedSource,displayedTee]);
 const sourceHoles=current?.holeNumbers??map?.holes()??[],holes=localTee?.holes.map(row=>row.number)??(sourceHoles.length?sourceHoles:(publicHoles?.length?publicHoles.map(hole=>hole.number):layout?.holeNumbers??[])),selected=current?.selectedTee;
 const sourceTees=current?.teeChoices??[];
 const selectedSourceLabel=confirmedSourceTee?sourceTees.find(tee=>tee.id===current?.teeId)?.name:undefined;
 const selectSourceTee=(id:string|number)=>{
  if(loading||!current||current.courseId===null||!map?.complete?.selectTee(id))return;
  onSourceTeeConfirmed?.(current.courseId,id);
  setTeePicker(false);
 };
 const mappedHolesOnly=holes.length>0&&sourceHoles.length===0&&!localTee&&!publicHoles?.length&&!!layout;
 const layoutChoiceHoles=!localTee&&!current&&layout?.directoryKey===course.key?layout.ambiguousHoleNumbers??[]:[];
 const listedHoles=layoutChoiceHoles.length?[...new Set([...holes,...layoutChoiceHoles])].sort((a,b)=>a-b):holes;
 const publicCourseId=localTee?.provider==='ClubScorecard'?undefined:openGolfCourseId(course);
 const [satelliteReady,setSatelliteReady]=useState(false);
 useEffect(()=>{
  if(!publicCourseId&&layout?.kind!=='opengolf-osm')return;
  let active=true;
  void satelliteAvailability(Platform.OS,NativeModules.SoulGolfTransientModule,
   hasSatelliteMapView(Platform.OS,name=>UIManager?.hasViewManagerConfig?.(name)===true),
   Constants.expoConfig?.extra?.soulGolfGoogleMaps?.androidConfigured===true)
   .then(status=>{if(active)setSatelliteReady(status.ready);});
  return()=>{active=false;};
 },[publicCourseId,layout?.kind]);
 const visibleThumbnails=(visibleHoles?.courseKey===course.key?visibleHoles.numbers:listedHoles).slice(0,5);
 const thumbnailHoles=visibleThumbnails
  .filter(number=>listedHoles.includes(number)&&!layoutChoiceHoles.includes(number)&&
    !(layout?.directoryKey===course.key&&layout.paths.has(number))&&
    !golfbertThumbnails?.[number]&&!reviewedThumbnails?.images[number]);
 const {diagrams}=useOpenGolfHoleDiagrams(publicCourseId,thumbnailHoles);
 const listedSourceTees=nines?sourceTees.filter(t=>!nines.full.some(card=>card.id===t.id)):sourceTees;
 const roundOption=map?.fieldRoundOptions?.().find(option=>String(option.courseId)===String(current?.courseId)&&String(option.teeId)===String(current?.teeId));
 const hasFairwayMapperHoleOne=layout?.kind==='fairwaymapper-osm'&&layout.directoryKey===course.key&&layout.paths.has(1)&&holes.includes(1);
 useEffect(()=>{
  if(!loading&&map)geometryDiagnostic?.('course_geometry_rendered',hasFairwayMapperHoleOne?'hole_one_thumbnail_geometry_ready':'hole_one_thumbnail_fallback',{attemptId:geometryAttemptId});
 },[loading,map,hasFairwayMapperHoleOne,geometryDiagnostic,geometryAttemptId]);
 const read=(n:number)=>map?.complete?.readHole?.(n)??(current?.holeNumber===n?current:null);
 const pars=holes.map(n=>read(n)?.par),totalPar=pars.length&&pars.every(p=>typeof p==='number'&&p>=1&&p<=10)?pars.reduce<number>((sum,p)=>sum+p!,0):null;
 const button=(text:string,onPress:()=>void,label=text)=><Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={{minHeight:44,paddingHorizontal:8,justifyContent:'center',borderRadius:radii.control,backgroundColor:premium.surface,borderWidth:1,borderColor:premium.gold}}><Text maxFontSizeMultiplier={1.2} style={{fontSize:12,fontWeight:'600',color:premium.forest}}>{text}</Text></Pressable>;
 const teeButton=(t:{id:string|number;name:string;cardDistance:number|null},selected:boolean,side?:string)=><Pressable key={String(t.id)} accessibilityRole="button" accessibilityLabel={'Select '+(side?side+' ':'')+'tee '+t.name} accessibilityState={{selected:selected}} onPress={()=>selectSourceTee(t.id)} style={{flex:side==='18 holes'?1:undefined,minHeight:44,minWidth:side==='18 holes'?0:72,paddingHorizontal:8,paddingVertical:4,alignItems:'center',justifyContent:'center',borderRadius:16,borderWidth:1,borderColor:premium.gold,backgroundColor:selected?premium.forest:premium.surface}}><View style={{flexDirection:'row',alignItems:'center',gap:5}}>{/^(blue|white|red)$/i.test(t.name.trim())&&<View style={{width:8,height:8,borderRadius:4,borderWidth:1,borderColor:premium.gold,backgroundColor:({blue:'#376999',white:'#FFFFFF',red:'#A84B4B'} as Record<string,string>)[t.name.toLowerCase().trim()]}}/>}<Text numberOfLines={1} style={{fontFamily:editorialFont,fontSize:14,fontWeight:'700',color:selected?premium.surface:premium.forest}}>{t.name}</Text></View>{!side&&teeCardLabel(t.name,t.id,current!.teeChoices,coverage).detail&&<Text style={{fontSize:10,color:selected?premium.surface:premium.forest}}>{teeCardLabel(t.name,t.id,current!.teeChoices,coverage).detail}</Text>}{t.cardDistance!==null&&<Text numberOfLines={1} adjustsFontSizeToFit style={{fontSize:12,color:selected?premium.surface:premium.forest}}>{(side==='Front 9'?'F9 ':side==='Back 9'?'B9 ':'')+t.cardDistance.toLocaleString('en-US')+(side==='18 holes'&&nines?.pairs?.find(p=>p.id===t.id)?.unit==='yards'?' yd':'')}</Text>}</Pressable>;
 return <View testID="course-hole-list" style={{flex:1,backgroundColor:ivory,padding:10,gap:5}}>
  <PremiumGolfHeader scenic compact courseName={course.name} navigation={<View style={{flexDirection:'row',justifyContent:'space-between',gap:8}}>{button('‹ Back to Courses',onBack,'Back to Courses')}{button('Overview',onOverview,'View full-course overview')}</View>}/>
  <FlatList style={{flex:1}} onViewableItemsChanged={reportVisibleHoles} ListHeaderComponent={<View style={{gap:7,paddingBottom:7}}>
   {favoriteAction&&<View style={{gap:spacing.xs}}>
    <Pressable testID="course-favorite-toggle" accessibilityRole="button"
      accessibilityLabel={favoriteAction.saved?'Remove from Favorites':'Save to Favorites'}
      accessibilityState={{selected:favoriteAction.saved,disabled:favoriteAction.disabled}}
      disabled={favoriteAction.disabled} onPress={favoriteAction.toggle}
      style={{minHeight:minimumTouch,justifyContent:'center',paddingHorizontal:spacing.sm,alignSelf:'flex-start'}}>
      <Text style={{...typography.caption,color:premium.forest}}>{favoriteAction.saved?'★  Saved in Favorites':'☆  Save to Favorites'}</Text>
    </Pressable>
    {!!favoriteAction.message&&<Text accessibilityLiveRegion="polite" style={{...typography.caption,color:colors.muted}}>{favoriteAction.message}</Text>}
    {favoriteAction.retry&&button('Retry Favorites',favoriteAction.retry)}
   </View>}
   {sourceTees.length||(current?.courseChoices.length??0)>1 ? <View style={roundSetupStyle}>
    {(current?.courseChoices.length??0)>1&&button('Layout',()=>setSelector(true),'Choose course layout')}
    {!!sourceTees.length&&<TeeBoxPicker selected={selectedSourceLabel} expanded={teePicker} onPress={()=>setTeePicker(value=>!value)}/>}
    <View testID="unified-tee-selector" style={{display:teePicker?'flex':'none',gap:6}}>
    {nines&&<ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:6}}>
     {nines.full.map(t=>teeButton({...t,cardDistance:t.distance},t.id===nines.fullTeeId,'18 holes'))}
     {nines.pairs?.map(t=>teeButton({...t,cardDistance:t.distance},nines.fullTeeId===undefined&&nines.selected.frontTeeId===t.frontTeeId&&nines.selected.backTeeId===t.backTeeId,'18 holes'))}
    </ScrollView>}
    {!!listedSourceTees.length&&<ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:6}}>
     {listedSourceTees.map(t=>teeButton(t,t.id===current?.teeId))}
    </ScrollView>}
    </View>
    {!sourceTees.length&&<Text style={{...typography.caption,color:colors.muted}}>Choose a course layout to view its tees.</Text>}
    {nines&&!nines.full.length&&!nines.pairs?.length&&<Text style={{fontSize:11,color:colors.muted}}>18-hole tee association unavailable</Text>}
    {!loading&&!roundOption&&onManualScoring&&button('Manual Scoring',onManualScoring)}
    {!confirmedSourceTee&&!!sourceTees.length&&<TeeBoxInstruction/>}
    {!!sourceTees.length&&onStartRound&&<RoundStartButton testID="start-round-from-course"
      onPress={!loading&&confirmedSourceTee&&roundOption?onStartRound:undefined}
      accessibilityLabel={roundOption&&confirmedSourceTee?`Start or resume ${roundOption.courseName} ${roundOption.teeName} round`:'Start Round'}/>}
    {nines?.pairs?.filter(t=>nines.fullTeeId===undefined&&t.frontTeeId===nines.selected.frontTeeId&&t.backTeeId===nines.selected.backTeeId&&t.distance!==null).map(t=><Text key={String(t.id)} style={{fontSize:12,color:premium.forest}}>Calculated 18-hole total · {t.distance?.toLocaleString('en-US')} {t.unit}</Text>)}
    <Text testID="selected-tee-facts" style={{fontSize:11,lineHeight:15,color:premium.forest}}>{totalPar!==null?'Par '+totalPar+' · ':''}{selectedPair?'Rating (9) F '+(frontFacts?.rating??'—')+' / B '+(backFacts?.rating??'—')+' · Slope (9) F '+(frontFacts?.slope??'—')+' / B '+(backFacts?.slope??'—'):selected?.associatedRows===18?'Rating '+(selected.rating??'—')+' · Slope '+(selected.slope??'—'):selected?.declaredRows===9?'Rating (9) '+(selected.rating??'—')+' · Slope (9) '+(selected.slope??'—'):'Rating / slope unavailable'}</Text>
    {!!selected&&selectedPair?.unit!=='yards'&&selectedPair?.unit!=='meters'&&<Text style={{fontSize:10,lineHeight:13,color:colors.muted}}>Published distance units unconfirmed</Text>}
   </View> : loading&&!allowFallbackWhileLoading?<TeeBoxesLoading key={course.key} showStart={!!onStartRound}/>:null}
   {(!loading||allowFallbackWhileLoading)&&!sourceTees.length&&<FallbackScorecard
    key={course.key+":"+memberId} course={course} memberId={memberId}
    onCard={onFallbackCard} onPublicHoles={onPublicHoles} onPlay={onPlayFallback} alternateScorecard={alternateScorecard} confirmedTeeName={confirmedFallbackTeeName} showHoleList={false} unavailable=""/>}
   {puttingCourse&&<Text style={typography.caption}>Putting course</Text>}
   {!loading&&!localTee&&!sourceTees.length&&onManualScoring&&button('Manual Scoring',onManualScoring)}
   {alternateTees}
   {(!mappedOptionsAvailable||holes.length>0)&&<Text accessibilityRole="header" style={{fontFamily:editorialFont,fontSize:18,fontWeight:'700',color:premium.forest}}>{mappedHolesOnly?'Mapped holes ('+holes.length+')':holes.length===18?'Holes (1–18)':'Holes'+(holes.length?' ('+holes.length+')':'')}</Text>}
  </View>} data={listedHoles} keyExtractor={n=>String(n)} extraData={current} initialNumToRender={5} maxToRenderPerBatch={5} windowSize={3} showsVerticalScrollIndicator={false} contentContainerStyle={{gap:6,paddingBottom:12}}
   ListEmptyComponent={mappedOptionsAvailable?undefined:<View style={{padding:spacing.lg}}><Text style={{...typography.body,color:colors.muted}}>{loading?'Loading hole information…':message||'Hole information is unavailable in this session.'}</Text></View>}
   renderItem={({item:n})=>{
    const local=localTee?.holes.find(hole=>hole.number===n),row=read(n),mapped=layout?.facts?.get(n);
    const thumbnailMapping=thumbnailCourse?directoryHoleMap(thumbnailCourse.id,layout,n,thumbnailCourse,course.key)??undefined:undefined;
    const hasIllustration=!!thumbnailCourse&&!!thumbnailMapping&&canRenderPremiumHoleThumbnail(thumbnailMapping);
    const layoutRequired=layoutChoiceHoles.includes(n);
    const reviewedImage=reviewedThumbnails?.images[n];
    const publicFacts=publicHoles?.find(hole=>hole.number===n);
    const mappedLayout=!layoutRequired&&layout?.directoryKey===course.key&&layout.paths.has(n)?layout:null;
    const publicThumbnail=(!layoutRequired&&visibleThumbnails.includes(n))
      ?(mappedLayout?.kind==='opengolf-osm'?mappedLayout:diagrams[n]):undefined;
    const illustration=<CourseCardIllustration courseKey={course.key} courseName={course.name} holeNumber={n}
      width={miniWidth-3} height={miniHeight-3}/>;
    let thumbnail:React.ReactNode;
    if(layoutRequired)thumbnail=illustration;
    else if(reviewedImage)thumbnail=<Image source={reviewedImage} testID={'reviewed-hole-thumbnail-'+n} resizeMode="cover" style={{width:'100%',height:'100%'}}/>;
    else if(hasIllustration)thumbnail=<GeometryHoleThumbnail course={thumbnailCourse!} holeNumber={n} mapping={thumbnailMapping} width={miniWidth} height={miniHeight}/>;
    else if(golfbertThumbnails?.[n])thumbnail=<GolfbertHoleThumbnail data={golfbertThumbnails[n]} hole={n} publishedYards={local?.yards} loading={false} width={miniWidth} height={miniHeight}/>;
    else if(publicThumbnail)thumbnail=<PublicHoleSatellite thumbnail layout={publicThumbnail} hole={n}
      width={miniWidth-3} height={miniHeight-3} satelliteReady={satelliteReady}
      fallback={<PremiumCourseThumbnail layout={publicThumbnail} hole={n} width={miniWidth-3} height={miniHeight-3}/>}/>;
    else if(mappedLayout)thumbnail=<PremiumCourseThumbnail layout={mappedLayout} hole={n} width={miniWidth} height={miniHeight}/>;
    else thumbnail=illustration;
    return <Pressable testID={'hole-row-'+n} accessibilityRole="button" accessibilityLabel={layoutRequired?'Choose a course layout for Hole '+n:'Open Hole '+n} onPress={layoutRequired?onBack:()=>onHole(n)} style={{minHeight:74,flexDirection:'row',gap:7,alignItems:'center',backgroundColor:premium.surface,padding:8,borderRadius:17,boxShadow:premium.shadow,borderWidth:1,borderColor:premium.line}}>
    <View style={{width:36,height:36,borderRadius:18,backgroundColor:premium.forest,borderColor:premium.gold,borderWidth:2,alignItems:'center',justifyContent:'center'}}><Text maxFontSizeMultiplier={1.3} adjustsFontSizeToFit numberOfLines={1} style={{fontFamily:editorialFont,fontSize:23,color:premium.surface}}>{n}</Text></View>
    <View style={{flex:1,minWidth:0,gap:3}}><Text style={{fontSize:17,fontFamily:editorialFont,fontWeight:'700',color:colors.forest}}>Hole {n}</Text>{layoutRequired?<Text style={{fontSize:11,color:colors.muted}}>Choose a course layout for this hole</Text>:puttingCourse?null:<View style={{flexDirection:'row',flexWrap:'wrap',columnGap:5}}><Text style={{fontSize:11,color:colors.ink}}>Par {local?.par??row?.par??(!map?mapped?.par:undefined)??publicFacts?.par??'—'}</Text><Text style={{fontSize:11,color:premium.gold}}>│</Text><Text style={{fontSize:11,color:colors.ink}}>{local?.yards===undefined?row?.cardDistance??'—':local.yards+' yd from tee'}{!local&&row?.distanceScope==='course-reference'?' ref':''}</Text><Text style={{fontSize:11,color:premium.gold}}>│</Text><Text style={{fontSize:11,color:colors.ink}}>Hcp {localHoleStrokeIndex(local)??row?.allocation??mapped?.allocation??publicFacts?.strokeIndex??'—'}</Text></View>}</View>
    <View pointerEvents="none" style={{width:miniWidth,height:miniHeight,borderRadius:10,borderWidth:1.2,borderColor:premium.gold,overflow:'hidden',backgroundColor:colors.mist,justifyContent:'center',alignItems:'center'}}>{thumbnail}</View><Text style={{width:10,color:premium.gold,fontSize:24}}>›</Text>
   </Pressable>;}}/>
  {layout&&<Text maxFontSizeMultiplier={1.2} style={{fontSize:9,lineHeight:12,color:colors.muted,textAlign:'center'}}>{layout.attribution}</Text>}
  {reviewedThumbnails&&<Text maxFontSizeMultiplier={1.2} style={{fontSize:9,lineHeight:12,color:colors.muted,textAlign:'center'}}>{reviewedThumbnails.attribution}</Text>}
  <Pressable accessibilityRole="button" onPress={()=>setLegal(true)} style={{minHeight:minimumTouch,justifyContent:'center',alignItems:'center'}}><Text style={{...typography.caption,color:colors.muted}}>Map information</Text></Pressable>
  <Modal visible={selector} transparent animationType="none" onRequestClose={()=>setSelector(false)}><View style={{flex:1,justifyContent:'center',backgroundColor:'#00000066',padding:24}}><View style={{backgroundColor:ivory,padding:20,borderRadius:radii.card,maxHeight:'80%',gap:8}}><Text accessibilityRole="header" style={typography.section}>Choose tee box</Text><ScrollView>{(current?.courseChoices.length??0)>1&&current?.courseChoices.map(c=><React.Fragment key={String(c.id)}>{button(c.name,()=>{map?.complete?.selectCourse(c.id);})}</React.Fragment>)}{current?.teeChoices.map(t=><Pressable key={String(t.id)} accessibilityRole="button" accessibilityState={{selected:t.id===current.teeId}} onPress={()=>{map?.complete?.selectTee(t.id);setSelector(false);}} style={{minHeight:minimumTouch,padding:12,borderRadius:12,backgroundColor:t.id===current.teeId?colors.mist:colors.surface,marginVertical:3}}><Text style={{...typography.body,color:colors.forest}}>{t.name}</Text></Pressable>)}</ScrollView>{button('Done',()=>setSelector(false))}</View></View></Modal>
  <Modal visible={legal} onRequestClose={()=>setLegal(false)}><View style={{flex:1,backgroundColor:ivory,padding:24,paddingTop:64,gap:16}}><Text style={typography.section}>Map information</Text>{reviewedThumbnails&&<View style={{gap:8}}><Text style={typography.body}>{reviewedThumbnails.description}</Text>{button(reviewedThumbnails.attribution,()=>{void Linking.openURL(reviewedThumbnails.sourceUrl).catch(()=>{});})}</View>}{publicCourseId&&<Text style={typography.caption}>{openGolfAttribution}</Text>}{layout&&<Text style={typography.body}>{layout.attribution}. Numbered playing paths frame Google imagery; surface membership and surveyed target accuracy are unverified.</Text>}{nines&&<View style={{gap:6}}><Text style={typography.action}>Nine-hole details & optional choices</Text>{(['front','back'] as const).map(side=><View key={side}><Text style={typography.caption}>{side==='front'?'Front 9':'Back 9'} · Rating {nines[side].find(t=>t.id===(side==='front'?nines.selected.frontTeeId:nines.selected.backTeeId))?.rating??'—'} · Slope {nines[side].find(t=>t.id===(side==='front'?nines.selected.frontTeeId:nines.selected.backTeeId))?.slope??'—'}</Text><ScrollView horizontal contentContainerStyle={{gap:5}}>{nines[side].map(t=>teeButton({...t,cardDistance:t.distance},t.id===(side==='front'?nines.selected.frontTeeId:nines.selected.backTeeId),side==='front'?'Front 9':'Back 9'))}</ScrollView></View>)}<Text style={typography.caption}>Nine-hole ratings are separate. Matched source color/type records apply to their verified hole rows; no 18-hole rating is manufactured.</Text></View>}<Text style={typography.body}>The scenic header is decorative Soulanova artwork. Hole thumbnails use available aerials or mapped outlines. The Illustration label identifies decorative artwork. Hole maps use coordinates for the selected hole. OpenStreetMap layouts provide approximate references. The Overview button opens the course-wide view.</Text><Text style={typography.body}>Course and tee details are shown only where available. Partial tee cards are applied only to their verified hole associations. Stony Ford scorecard yards for the reviewed November19 snapshot were confirmed by the owner at20:28ET; its combined totals are checked against all18 underlying hole distances. Other published distance units remain unconfirmed. Nine-hole ratings and slopes cannot be added or averaged into an 18-hole rating.</Text>{layout&&button('OpenStreetMap attribution',()=>{void Linking.openURL('https://www.openstreetmap.org/copyright').catch(()=>{});})}{button('Google Maps terms',()=>{void Linking.openURL('https://maps.google.com/help/terms_maps/').catch(()=>{});})}{button('Close',()=>setLegal(false))}</View></Modal>
 </View>;
}
