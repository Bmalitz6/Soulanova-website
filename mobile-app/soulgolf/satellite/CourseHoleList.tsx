import {localHoleStrokeIndex} from '../fieldRound';
import type {Hole} from '../canonical/src/domain/types';
import type {LocalCourseCard} from '../fieldRound';
import {FallbackScorecard,type ScorecardSelection} from './FallbackScorecard';
import type {AppScorecard} from './golfCoreScorecard';
import {RoundStartButton,TeeBoxPicker,TeeBoxesLoading,compactRoundControlsStyle} from './TeeRoundControls';
import type {GeometryDiagnostic} from '../fairwaymapper/memberGeometry';
import {readNines} from '../courseCache/nines';
import {inspectTeeCoverage,teeCardLabel,type TeeCoverage} from '../presentation/teeCards';
import {HoleThumbnail as GeometryHoleThumbnail} from '../courseExplorer/courseExplorer';
import {canRenderPremiumHoleThumbnail} from '../courseExplorer/domain/holeArtwork';
import {directoryCourseGeometry,directoryHoleMap} from '../courseExplorer/adapters';
import React,{useCallback,useEffect,useRef,useState,useSyncExternalStore} from 'react';
import {FlatList,Image,Linking,Modal,Pressable,ScrollView,Text,View} from 'react-native';
import type {DiscoveryCourse} from '../canonical/src/domain/teeTimes/types';
import type {CourseMapSession} from '../memberCourses/flow';
import {colors,minimumTouch,radii,spacing,typography} from '../../design/tokens';
import {type OwnerExportLayout} from './ownerExportLayout';
import {CourseCardIllustration} from '../memberCourses/CourseCardIllustration';
import {GolfbertHoleThumbnail,type MappedHolePreview} from './GolfbertHoleThumbnail';
import {GolfCoreSourceLink} from '../GolfCoreSourceLink';
import {PremiumCourseThumbnail} from './PremiumCourseThumbnail';
import {openGolfCourseId,useOpenGolfHoleDiagrams} from './openGolfHoleDiagrams';
import {isPuttingCourse,openGolfAttribution} from '../canonical/src/data/openGolf';
import type {ReviewedHoleThumbnails} from './reviewedHoleThumbnails';
import {PremiumGolfHeader} from './PremiumGolfHeader';
import {golfPremium} from './premiumTheme';
import {editorialFont} from '../canonical/src/components/ui';
const premium={...golfPremium,forest:'#123D32',ivory:'#F8F5ED',gold:'#C5A568',goldBorder:'#C5A56870'};
const none=()=>null,noop=()=>()=>{},ivory=premium.ivory;
const miniWidth=54,miniHeight=42;
const holeColumns={hole:{flex:1.25,minWidth:0},par:{flex:1,minWidth:0},distance:{flex:1.6,minWidth:0}} as const;
export type FavoriteAction={saved:boolean;disabled:boolean;message:string;retry?:()=>void;toggle:()=>void};
export function CourseHoleList({favoriteAction,course,map,onBack,onHole,onOverview,onStartRound,confirmedSourceTee,onSourceTeeConfirmed,onManualScoring,onPlayFallback,alternateTees,alternateScorecard,mappedOptionsAvailable,allowFallbackWhileLoading,localTee,confirmedFallbackTeeName,onFallbackCard,memberId,loading=false,message='',layout=null,geometryDiagnostic,geometryAttemptId,golfbertThumbnails,reviewedThumbnails,onVisibleHoles,publicHoles,onPublicHoles,nationalScorecard,nationalPending}:{nationalScorecard?:AppScorecard|null;nationalPending?:boolean;publicHoles?:readonly Hole[];onPublicHoles?:(holes:readonly Hole[])=>void;reviewedThumbnails?:ReviewedHoleThumbnails;golfbertThumbnails?:Readonly<Partial<Record<number,MappedHolePreview|null>>>;onVisibleHoles?:(holes:number[])=>void;favoriteAction?:FavoriteAction;alternateTees?:React.ReactNode;alternateScorecard?:(imageryOnly:boolean,retryScorecard?:()=>void)=>React.ReactNode;mappedOptionsAvailable?:boolean;allowFallbackWhileLoading?:boolean;localTee?:LocalCourseCard;confirmedFallbackTeeName?:string;onFallbackCard?:ScorecardSelection;confirmedSourceTee?:boolean;onSourceTeeConfirmed?:(courseId:string|number,teeId:string|number)=>void;memberId?:string;onPlayFallback?:(card:LocalCourseCard)=>void;onManualScoring?:()=>void;geometryDiagnostic?:GeometryDiagnostic;geometryAttemptId?:string;layout?:OwnerExportLayout|null;course:DiscoveryCourse;map:CourseMapSession|null;onBack:()=>void;onHole:(n:number)=>void;onOverview:()=>void;onStartRound?:()=>void;loading?:boolean;message?:string}){
 const puttingCourse=isPuttingCourse(course.name);
 const [visibleHoles,setVisibleHoles]=useState<{courseKey:string;numbers:number[]}>();
 const [selectedNine,setSelectedNine]=useState<{courseKey:string;back:boolean}>();
 const list=useRef<FlatList<number>>(null);
 const reportVisibleHoles=useCallback(({viewableItems}:{viewableItems:{item:number}[]})=>{
  const numbers=viewableItems.map(row=>row.item);
  setVisibleHoles(previous=>previous?.courseKey===course.key&&previous.numbers.join(',')===numbers.join(',')
    ?previous:{courseKey:course.key,numbers});
  onVisibleHoles?.(numbers);
 },[course.key,onVisibleHoles]);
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
 const splitNines=listedHoles.length>9&&listedHoles.every(number=>number<=18)&&listedHoles.some(number=>number<=9);
 const backNine=splitNines&&(selectedNine?.courseKey===course.key?selectedNine?.back??false:(current?.holeNumber??0)>9);
 const shownHoles=splitNines?listedHoles.filter(number=>(number>9)===backNine):listedHoles;
 const changeNine=(next:boolean)=>{
  if(next===backNine)return;
  setSelectedNine({courseKey:course.key,back:next});
  const nextHoles=listedHoles.filter(number=>(number>9)===next).slice(0,5);
  setVisibleHoles({courseKey:course.key,numbers:nextHoles});
  onVisibleHoles?.(nextHoles);
  list.current?.scrollToOffset({offset:0,animated:false});
 };
 const publicCourseId=localTee?.provider==='ClubScorecard'?undefined:openGolfCourseId(course);
 const visibleFromList=visibleHoles?.courseKey===course.key?visibleHoles.numbers.filter(number=>shownHoles.includes(number)):[];
 const visibleThumbnails=(visibleFromList.length?visibleFromList:shownHoles).slice(0,5);
 const thumbnailHoles=visibleThumbnails
  .filter(number=>listedHoles.includes(number)&&!layoutChoiceHoles.includes(number)&&
    !(layout?.directoryKey===course.key&&layout.paths.has(number))&&
    !golfbertThumbnails?.[number]&&!reviewedThumbnails?.images[number]);
 const {diagrams}=useOpenGolfHoleDiagrams(publicCourseId,thumbnailHoles,0,course);
 const unifiedTees=new Set(nines?.full.map(card=>card.id));
 for(const pair of nines?.pairs??[]){
  unifiedTees.add(pair.frontTeeId);
  unifiedTees.add(pair.backTeeId);
 }
 const listedSourceTees=sourceTees.filter(tee=>!unifiedTees.has(tee.id));
 const roundOption=map?.fieldRoundOptions?.().find(option=>String(option.courseId)===String(current?.courseId)&&String(option.teeId)===String(current?.teeId));
 const hasFairwayMapperHoleOne=layout?.kind==='fairwaymapper-osm'&&layout.directoryKey===course.key&&layout.paths.has(1)&&holes.includes(1);
 useEffect(()=>{
  if(!loading&&map)geometryDiagnostic?.('course_geometry_rendered',hasFairwayMapperHoleOne?'hole_one_thumbnail_geometry_ready':'hole_one_thumbnail_fallback',{attemptId:geometryAttemptId});
 },[loading,map,hasFairwayMapperHoleOne,geometryDiagnostic,geometryAttemptId]);
 const read=(n:number)=>map?.complete?.readHole?.(n)??(current?.holeNumber===n?current:null);
 const pars=holes.map(n=>read(n)?.par),totalPar=pars.length&&pars.every(p=>typeof p==='number'&&p>=1&&p<=10)?pars.reduce<number>((sum,p)=>sum+p!,0):null;
 const button=(text:string,onPress:()=>void,label=text)=><Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={{minHeight:44,paddingHorizontal:8,justifyContent:'center',borderRadius:radii.control,backgroundColor:premium.surface,borderWidth:1,borderColor:premium.gold}}><Text maxFontSizeMultiplier={1.2} style={{fontSize:12,fontWeight:'600',color:premium.forest}}>{text}</Text></Pressable>;
 const teeButton=(t:{id:string|number;name:string;cardDistance:number|null},selected:boolean,side?:string)=><Pressable key={String(t.id)} accessibilityRole="button" accessibilityLabel={'Select '+(side?side+' ':'')+'tee '+t.name} accessibilityState={{selected:selected}} onPress={()=>selectSourceTee(t.id)} style={{flex:side==='18 holes'?1:undefined,minHeight:44,minWidth:side==='18 holes'?0:72,paddingHorizontal:8,paddingVertical:4,alignItems:'center',justifyContent:'center',borderRadius:16,borderWidth:1,borderColor:premium.gold,backgroundColor:selected?premium.forest:premium.surface}}><View style={{flexDirection:'row',alignItems:'center',gap:5}}>{/^(blue|white|red)$/i.test(t.name.trim())&&<View style={{width:8,height:8,borderRadius:4,borderWidth:1,borderColor:premium.gold,backgroundColor:({blue:'#376999',white:'#FFFFFF',red:'#A84B4B'} as Record<string,string>)[t.name.toLowerCase().trim()]}}/>}<Text numberOfLines={1} style={{fontFamily:editorialFont,fontSize:14,fontWeight:'700',color:selected?premium.surface:premium.forest}}>{t.name}</Text></View>{!side&&teeCardLabel(t.name,t.id,current!.teeChoices,coverage).detail&&<Text style={{fontSize:10,color:selected?premium.surface:premium.forest}}>{teeCardLabel(t.name,t.id,current!.teeChoices,coverage).detail}</Text>}{t.cardDistance!==null&&<Text numberOfLines={1} adjustsFontSizeToFit style={{fontSize:12,color:selected?premium.surface:premium.forest}}>{(side==='Front 9'?'F9 ':side==='Back 9'?'B9 ':'')+t.cardDistance.toLocaleString('en-US')+(side==='18 holes'&&nines?.pairs?.find(p=>p.id===t.id)?.unit==='yards'?' yd':'')}</Text>}</Pressable>;
 const teeFacts=<Text testID="selected-tee-facts" style={{fontSize:11,lineHeight:15,color:premium.forest}}>
  {totalPar!==null?'Par '+totalPar+' · ':''}
  {selectedPair?'Rating (9) F '+(frontFacts?.rating??'—')+' / B '+(backFacts?.rating??'—')+' · Slope (9) F '+(frontFacts?.slope??'—')+' / B '+(backFacts?.slope??'—'):selected?.associatedRows===18?'Rating '+(selected.rating??'—')+' · Slope '+(selected.slope??'—'):selected?.declaredRows===9?'Rating (9) '+(selected.rating??'—')+' · Slope (9) '+(selected.slope??'—'):'Rating / slope unavailable'}
 </Text>;
 const location=[course.city,course.state].filter(Boolean).join(', ');
 const holeCount=holes.length?holes.length+(mappedHolesOnly?' mapped':holes.length===1?' hole':' holes'):null;
 const courseLocation=[location,holeCount].filter(Boolean).join(' · ');
 return <View testID="course-hole-list" style={{flex:1,backgroundColor:ivory,paddingHorizontal:10}}>
  <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8}}>
   <Pressable accessibilityRole="button" accessibilityLabel="Back to Courses" onPress={onBack}
     style={{minHeight:minimumTouch,minWidth:72,justifyContent:'center'}}>
    <Text style={{fontSize:14,fontWeight:'700',color:premium.forest}}>‹ Courses</Text>
   </Pressable>
   <Text style={{fontFamily:editorialFont,fontSize:19,color:premium.forest}}>SoulGolf</Text>
   {favoriteAction?<View>
    <Pressable testID="course-favorite-toggle" accessibilityRole="button"
      accessibilityLabel={favoriteAction.saved?'Remove from Favorites':'Save to Favorites'}
      accessibilityState={{selected:favoriteAction.saved,disabled:favoriteAction.disabled}}
      disabled={favoriteAction.disabled} onPress={favoriteAction.toggle}
      style={{minHeight:minimumTouch,minWidth:72,justifyContent:'center',alignItems:'flex-end',paddingRight:9}}>
      <Text style={{fontSize:23,color:favoriteAction.saved?premium.gold:premium.forest}}>{favoriteAction.saved?'★':'☆'}</Text>
    </Pressable>
   </View>:<View style={{width:72}}/>}
  </View>
  <FlatList ref={list} style={{flex:1}} onViewableItemsChanged={reportVisibleHoles} ListHeaderComponent={<View style={{gap:5,paddingBottom:5}}>
   <PremiumGolfHeader scenic compact courseName={course.name} courseLocation={courseLocation}/>
   {favoriteAction&&(!!favoriteAction.message||favoriteAction.retry)&&<View style={{gap:spacing.xs}}>
    {!!favoriteAction.message&&<Text accessibilityLiveRegion="polite" style={{...typography.caption,color:colors.muted}}>{favoriteAction.message}</Text>}
    {favoriteAction.retry&&button('Retry Favorites',favoriteAction.retry)}
   </View>}
   <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8}}>
    <Pressable accessibilityRole="button" accessibilityLabel="View full-course overview" onPress={onOverview}
      style={{minHeight:minimumTouch,paddingHorizontal:4,justifyContent:'center'}}>
     <Text style={{fontSize:13,fontWeight:'700',color:premium.forest}}>Overview ›</Text>
    </Pressable>
    <Pressable testID="course-map-information" accessibilityRole="button" onPress={()=>setLegal(true)}
      style={{minHeight:minimumTouch,paddingHorizontal:4,justifyContent:'center'}}>
     <Text style={{fontSize:12,color:colors.muted}}>Map information</Text>
    </Pressable>
   </View>
   {sourceTees.length||(current?.courseChoices.length??0)>1 ? <View style={{gap:4}}>
    {(current?.courseChoices.length??0)>1&&button('Layout',()=>setSelector(true),'Choose course layout')}
    {!!sourceTees.length&&<View style={compactRoundControlsStyle}>
     <View style={{flex:1,minWidth:0}}>
      <TeeBoxPicker selected={selectedSourceLabel} expanded={teePicker} onPress={()=>setTeePicker(value=>!value)}>
       <View testID="unified-tee-selector" style={{gap:4}}>
        {nines?.full.map(t=>teeButton({...t,cardDistance:t.distance},t.id===nines.fullTeeId,'18 holes'))}
        {nines?.pairs?.map(t=>teeButton({...t,cardDistance:t.distance},nines.fullTeeId===undefined&&nines.selected.frontTeeId===t.frontTeeId&&nines.selected.backTeeId===t.backTeeId,'18 holes'))}
        {listedSourceTees.map(t=>teeButton(t,t.id===current?.teeId))}
       </View>
       {confirmedSourceTee&&teeFacts}
      </TeeBoxPicker>
     </View>
     {onStartRound&&<RoundStartButton compact label="Start round" testID="start-round-from-course"
       onPress={!loading&&confirmedSourceTee&&roundOption?onStartRound:undefined}
       accessibilityLabel={roundOption&&confirmedSourceTee?`Start or resume ${roundOption.courseName} ${roundOption.teeName} round`:'Start Round'}/>}
    </View>}
    {!loading&&!roundOption&&onManualScoring&&button('Manual Scoring',onManualScoring)}
   </View> : loading&&!allowFallbackWhileLoading?<TeeBoxesLoading compact key={course.key} showStart={!!onStartRound}/>:null}
   {(!loading||allowFallbackWhileLoading)&&!sourceTees.length&&<FallbackScorecard
    key={course.key+":"+memberId} course={course} memberId={memberId}
    onCard={onFallbackCard} nationalScorecard={nationalScorecard} nationalPending={nationalPending} onPublicHoles={onPublicHoles} onPlay={onPlayFallback} alternateScorecard={alternateScorecard} confirmedTeeName={confirmedFallbackTeeName} showHoleList={false} compact unavailable=""/>}
   {puttingCourse&&<Text style={typography.caption}>Putting course</Text>}
   {!loading&&!localTee&&!sourceTees.length&&onManualScoring&&button('Manual Scoring',onManualScoring)}
   {alternateTees}
   {layout?.kind==='golfcore'&&<GolfCoreSourceLink sourceURL={layout.sourceURL} map/>}
   {(layout&&layout.kind!=='golfcore'||reviewedThumbnails)&&<Text style={{fontSize:10,lineHeight:13,color:colors.muted}}>
    {[layout?.kind==='golfcore'?undefined:layout?.attribution,reviewedThumbnails?.attribution].filter(Boolean).join(' · ')}
   </Text>}
   {splitNines&&<View testID="course-nine-picker" style={{flexDirection:'row',alignSelf:'flex-start',gap:3,backgroundColor:colors.mist,borderRadius:9,paddingHorizontal:3}}>
    {[false,true].map(back=><Pressable key={String(back)} accessibilityRole="tab" accessibilityLabel={back?'Back 9':'Front 9'}
      accessibilityState={{selected:back===backNine}} onPress={()=>changeNine(back)}
      style={{minHeight:minimumTouch,justifyContent:'center',paddingHorizontal:12,borderRadius:8,
        backgroundColor:back===backNine?premium.forest:undefined}}>
     <Text style={{fontSize:12,fontWeight:'700',color:back===backNine?premium.surface:premium.forest}}>{back?'Back 9':'Front 9'}</Text>
    </Pressable>)}
   </View>}
   {!!shownHoles.length&&<View style={{flexDirection:'row',alignItems:'center',paddingHorizontal:9,paddingVertical:3,gap:5}}>
    <Text accessibilityRole="header" style={{...holeColumns.hole,fontSize:11,color:colors.muted}}>{mappedHolesOnly?'Mapped hole':'Hole'}</Text>
    {!puttingCourse&&<>
     <Text style={{...holeColumns.par,fontSize:11,color:colors.muted}}>Par</Text>
     <Text style={{...holeColumns.distance,fontSize:11,color:colors.muted}}>Distance</Text>
    </>}
    <View style={{width:miniWidth+17}}/>
   </View>}
  </View>} data={shownHoles} keyExtractor={n=>String(n)} extraData={current} initialNumToRender={5} maxToRenderPerBatch={5} windowSize={3} showsVerticalScrollIndicator={false} contentContainerStyle={{gap:3,paddingBottom:8}}
   ListEmptyComponent={mappedOptionsAvailable?undefined:<View style={{padding:spacing.lg}}><Text style={{...typography.body,color:colors.muted}}>{loading?'Loading hole information…':message||'Hole information is unavailable in this session.'}</Text></View>}
   renderItem={({item:n})=>{
    const local=localTee?.holes.find(hole=>hole.number===n),row=read(n),mapped=layout?.facts?.get(n);
    const thumbnailMapping=thumbnailCourse?directoryHoleMap(thumbnailCourse.id,layout,n,thumbnailCourse,course.key)??undefined:undefined;
    const hasIllustration=!!thumbnailCourse&&!!thumbnailMapping&&canRenderPremiumHoleThumbnail(thumbnailMapping);
    const layoutRequired=layoutChoiceHoles.includes(n);
    const publicFacts=publicHoles?.find(hole=>hole.number===n);
    const mappedLayout=!layoutRequired&&layout?.directoryKey===course.key&&layout.paths.has(n)?layout:null;
    const thumbnailLayout=mappedLayout??(!layoutRequired&&visibleThumbnails.includes(n)?diagrams[n]:undefined);
    const reviewedImage=reviewedThumbnails?.images[n];
    const illustration=<CourseCardIllustration courseKey={course.key} courseName={course.name} holeNumber={n}
      width={miniWidth-3} height={miniHeight-3}/>;
    let thumbnail:React.ReactNode;
    if(layoutRequired)thumbnail=illustration;
    else if(hasIllustration)thumbnail=<GeometryHoleThumbnail course={thumbnailCourse!} holeNumber={n} mapping={thumbnailMapping} width={miniWidth} height={miniHeight}/>;
    else if(reviewedImage)thumbnail=<Image source={reviewedImage} accessibilityLabel={reviewedThumbnails?.attribution}
      resizeMode="contain" style={{width:miniWidth,height:miniHeight}}/>;
    else if(golfbertThumbnails?.[n])thumbnail=<GolfbertHoleThumbnail data={golfbertThumbnails[n]} hole={n} publishedYards={local?.yards}
      loading={false} width={miniWidth} height={miniHeight} fallback={illustration}/>;
    else if(thumbnailLayout)thumbnail=<PremiumCourseThumbnail layout={thumbnailLayout} hole={n} width={miniWidth} height={miniHeight}/>;
    else thumbnail=illustration;
    const par=local?.par??row?.par??(!map?mapped?.par:undefined)??publicFacts?.par;
    const distance=local?.yards===undefined
      ?row?.cardDistance!=null?String(row.cardDistance)+(row.distanceScope==='course-reference'?' ref.':''):'—'
      :local.yards+' yd';
    const strokeIndex=localHoleStrokeIndex(local)??row?.allocation??mapped?.allocation??publicFacts?.strokeIndex;
    const facts=[par!=null?'Par '+par:null,distance==='—'?null:distance,strokeIndex!=null?'Handicap '+strokeIndex:null].filter(Boolean).join(', ');
    return <Pressable testID={'hole-row-'+n} accessibilityRole="button"
     accessibilityLabel={layoutRequired?'Choose a course layout for Hole '+n:'Open Hole '+n}
     accessibilityHint={puttingCourse||layoutRequired?undefined:facts}
     onPress={layoutRequired?onBack:()=>onHole(n)}
     style={{minHeight:48,flexDirection:'row',gap:5,alignItems:'center',backgroundColor:premium.surface,
       paddingHorizontal:8,paddingVertical:3,borderRadius:10,borderWidth:1,borderColor:premium.line}}>
     <View style={holeColumns.hole}>
      <View style={{width:29,minHeight:29,borderRadius:15,backgroundColor:colors.mist,justifyContent:'center',alignItems:'center'}}>
       <Text style={{fontSize:14,fontWeight:'800',color:premium.forest}}>{n}</Text>
      </View>
     </View>
     {layoutRequired?<Text style={{flex:2.6,fontSize:12,color:colors.muted}}>Choose layout</Text>:!puttingCourse&&<>
      <Text style={{...holeColumns.par,fontSize:13,color:colors.ink}}>{par??'—'}</Text>
      <Text style={{...holeColumns.distance,fontSize:13,color:colors.ink}}>{distance}</Text>
     </>}
     <View testID="hole-thumbnail-frame" pointerEvents="none" style={{width:miniWidth,height:miniHeight,
       borderRadius:6,overflow:'hidden',backgroundColor:colors.mist,justifyContent:'center',alignItems:'center'}}>{thumbnail}</View>
     <Text style={{width:12,color:premium.forest,fontSize:19}}>›</Text>
   </Pressable>;}}/>
  <Modal visible={selector} transparent animationType="none" onRequestClose={()=>setSelector(false)}><View style={{flex:1,justifyContent:'center',backgroundColor:'#00000066',padding:24}}><View style={{backgroundColor:ivory,padding:20,borderRadius:radii.card,maxHeight:'80%',gap:8}}><Text accessibilityRole="header" style={typography.section}>Choose tee box</Text><ScrollView>{(current?.courseChoices.length??0)>1&&current?.courseChoices.map(c=><React.Fragment key={String(c.id)}>{button(c.name,()=>{map?.complete?.selectCourse(c.id);})}</React.Fragment>)}{current?.teeChoices.map(t=><Pressable key={String(t.id)} accessibilityRole="button" accessibilityState={{selected:t.id===current.teeId}} onPress={()=>{map?.complete?.selectTee(t.id);setSelector(false);}} style={{minHeight:minimumTouch,padding:12,borderRadius:12,backgroundColor:t.id===current.teeId?colors.mist:colors.surface,marginVertical:3}}><Text style={{...typography.body,color:colors.forest}}>{t.name}</Text></Pressable>)}</ScrollView>{button('Done',()=>setSelector(false))}</View></View></Modal>
  <Modal visible={legal} onRequestClose={()=>setLegal(false)}>
   <ScrollView style={{flex:1,backgroundColor:ivory}} contentContainerStyle={{padding:24,paddingTop:64,gap:12}}>
    <Text accessibilityRole="header" style={typography.section}>Map information</Text>
    {layout?.nationalPack&&<Text testID="national-course-map-source" style={typography.caption}>
     National course map · {layout.holeNumbers.length} holes{layout.nationalDelivery==='hosted'?' · Live catalogue':layout.nationalDelivery==='cached'||layout.nationalDelivery==='bundled'?' · Saved map':''}
    </Text>}
    {reviewedThumbnails&&<View style={{gap:6}}>
     <Text style={typography.body}>{reviewedThumbnails.description}</Text>
     {button(reviewedThumbnails.attribution,()=>{void Linking.openURL(reviewedThumbnails.sourceUrl).catch(()=>{});})}
    </View>}
    {publicCourseId&&<Text style={typography.caption}>{openGolfAttribution}</Text>}
    {layout&&<Text style={typography.caption}>{layout.attribution}</Text>}
    <Text style={typography.body}>Mapped paths and yardages are approximate. Thumbnails labeled Illustration are decorative.</Text>
    {selected&&teeFacts}
    {nines&&<View style={{gap:6}}>
     <Text style={typography.action}>Nine-hole tee details</Text>
     {(['front','back'] as const).map(side=>{
      const selectedId=side==='front'?nines.selected.frontTeeId:nines.selected.backTeeId;
      const facts=nines[side].find(tee=>tee.id===selectedId);
      return <View key={side} style={{gap:4}}>
       <Text style={typography.caption}>{side==='front'?'Front 9':'Back 9'} · Rating {facts?.rating??'—'} · Slope {facts?.slope??'—'}</Text>
       <ScrollView horizontal contentContainerStyle={{gap:5}}>
        {nines[side].map(t=>teeButton({...t,cardDistance:t.distance},t.id===selectedId,side==='front'?'Front 9':'Back 9'))}
       </ScrollView>
      </View>;
     })}
     <Text style={typography.caption}>Ratings and slopes apply to the individual nines.</Text>
    </View>}
    {!!selected&&selectedPair?.unit!=='yards'&&selectedPair?.unit!=='meters'&&
      <Text style={typography.caption}>Published distance units may be unconfirmed.</Text>}
    {layout&&button('OpenStreetMap attribution',()=>{void Linking.openURL('https://www.openstreetmap.org/copyright').catch(()=>{});})}
    {button('Google Maps terms',()=>{void Linking.openURL('https://maps.google.com/help/terms_maps/').catch(()=>{});})}
    {button('Close',()=>setLegal(false))}
   </ScrollView>
  </Modal>
 </View>;
}
