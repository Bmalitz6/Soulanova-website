import React,{useCallback,useMemo,useState} from 'react';
import {ActivityIndicator,FlatList,Keyboard,Platform,Pressable,Text,TextInput,View} from 'react-native';
import type {CourseFlowSnapshot} from './flow';
import type {DiscoveryCourse,TeeFilters} from '../canonical/src/domain/teeTimes/types';
import {colors,minimumTouch,radii,spacing,typography} from '../../design/tokens';
import {customerCourseAccess} from '../presentation/courseAccessLabel';
import {golfPremium as premium} from '../satellite/premiumTheme';
import {PremiumGolfHeader} from '../satellite/PremiumGolfHeader';
import {CourseThumbnail} from './CourseThumbnail';
import type {FavoriteArtworkLoader} from './favoriteCourseArtwork';
import type {FairwayMapperThumbnail} from '../fairwaymapper/memberGeometry';
import {editorialFont} from '../canonical/src/components/ui';
import {groupCourseSearchResults,type CourseSearchRow} from './courseSearchGroups';
import {courseFeedback} from '../premiumMap/presentation';
import {FAVORITE_COURSE_LIMIT} from './favoriteCourses';
import {austriaBetaEnabled,isAustriaBetaCourse} from './austriaBeta';
export type CourseListTab='near'|'recent'|'browse'|'favorites';
type FavoriteList={courses:readonly DiscoveryCourse[];ready:boolean;saving:boolean;message:string;
 retry:()=>void;open:(course:DiscoveryCourse)=>unknown;remove:(course:DiscoveryCourse)=>void};
type SelectionState=Pick<CourseFlowSnapshot,'busy'|'searching'|'discoveryFallback'|'filters'|'results'|'searched'|'message'|'radiusAvailable'|'courseOutcomes'|'searchError'|'candidateSelection'>;
export type SelectionActions={edit:(patch:Partial<Pick<TeeFilters,'location'|'countryCode'|'courseName'|'radiusMiles'>>)=>void;searchNearby:()=>unknown;refreshNearby?:(radius?:5|10|25|50)=>unknown;searchPlace:()=>unknown;browseVerifiedDirectory?:()=>void;preview:(course:DiscoveryCourse)=>unknown;chooseCourseCandidate?:(course:DiscoveryCourse,publicId:string)=>unknown};
// Presentation only. No credentials, licensed payload, provider, location or persistence implementation.
export function CourseSelectionView({state,actions:flow,onBack,loadGeometry,loadFavoriteArtwork,initialTab='near',onTabChange,favorites,trialPreview}:{state:SelectionState;actions:SelectionActions;onBack?:()=>void;ownerLayoutsAllowed?:boolean;loadGeometry?:(course:DiscoveryCourse)=>Promise<FairwayMapperThumbnail|null>;loadFavoriteArtwork?:FavoriteArtworkLoader;initialTab?:CourseListTab;onTabChange?:(tab:CourseListTab)=>void;favorites?:FavoriteList;trialPreview?:React.ReactNode}){
 const results=useMemo(()=>groupCourseSearchResults(state.results),[state.results]);
 const [expanded,setExpanded]=useState<string>();
 const [details,setDetails]=useState(false);
 const [tab,setTab]=useState<CourseListTab>(initialTab),[country,setCountry]=useState(state.filters.countryCode??'US'),[city,setCity]=useState(''),[region,setRegion]=useState(''),[zip,setZip]=useState(''),[browseError,setBrowseError]=useState('');
 const austriaEnabled=austriaBetaEnabled();
 const inFavorites=tab==='favorites';
 const favoriteRows=useMemo<readonly CourseSearchRow[]>(()=>favorites?.courses.map(course=>({course}))??[],[favorites?.courses]);
 const rows=inFavorites?favoriteRows:tab==='recent'?[]:results;
 const [viewable,setViewable]=useState<string[]>([]);
 const onViewableItemsChanged=useCallback(({viewableItems}:{viewableItems:{item:CourseSearchRow}[]})=>{
  const keys=viewableItems.map(item=>item.item.course.key).slice(0,3);
  if(keys.length)setViewable(old=>old.join()===keys.join()?old:keys);
 },[]);
 const visible=rows.some(row=>viewable.includes(row.course.key))
  ?viewable:rows.slice(0,3).map(row=>row.course.key);
 const tabs:readonly (readonly [CourseListTab,string])[]=favorites
  ? [['near','Near Me'],['recent','Recent'],['browse','Browse'],['favorites','Favorites']]
  : [['near','Near Me'],['recent','Recent'],['browse','Browse']];
 const button=(label:string,onPress:()=>void,disabled=false)=>{const primary=/^(Find Courses|Finding courses|Search courses)/.test(label);return <Pressable accessibilityRole="button" accessibilityState={{disabled}} disabled={disabled} onPress={onPress} style={{minHeight:minimumTouch,padding:spacing.sm,backgroundColor:primary?premium.forest:premium.surface,borderRadius:radii.card,borderWidth:1,borderColor:premium.goldBorder,justifyContent:'center'}}><Text maxFontSizeMultiplier={1.3} style={{...typography.body,color:primary?premium.surface:colors.teal,textAlign:'center'}}>{label}</Text></Pressable>;};
 const submitBrowse = () => {
  if (state.busy) return;
  Keyboard.dismiss();
  const countryCode = country.trim().toUpperCase();
  const location = zip.trim() || (city.trim() ? [city.trim(), region.trim()].filter(Boolean).join(', ') : region.trim());
  if (!/^[A-Z]{2}$/.test(countryCode)) {
   setBrowseError('Enter the two-letter country code for this course.');
   return;
  }
  if (!location && !state.filters.courseName.trim() && !(austriaEnabled && countryCode==='AT')) {
   setBrowseError('Enter a city, postal code, or course name.');
   return;
  }
  setBrowseError('');
  flow.edit({countryCode, location});
  void flow.searchPlace();
 };
 const browseAustria = () => {
  Keyboard.dismiss();
  setTab('browse');
  onTabChange?.('browse');
  setCountry('AT');
  setCity('');
  setRegion('');
  setZip('');
  setBrowseError('');
  flow.edit({countryCode:'AT', location:'', courseName:''});
  void flow.searchPlace();
 };
 return <View testID="member-course-flow" style={{flex:1,backgroundColor:premium.ivory}}>
  <FlatList
   style={{flex:1}}
   automaticallyAdjustKeyboardInsets={Platform.OS==='ios'}
   keyboardDismissMode={Platform.OS==='ios'?'interactive':'on-drag'}
   keyboardShouldPersistTaps="handled"
   data={rows}
   keyExtractor={row=>row.course.key}
   onViewableItemsChanged={onViewableItemsChanged}
   initialNumToRender={3}
   maxToRenderPerBatch={3}
   windowSize={3}
   extraData={[visible,state.busy,expanded,state.candidateSelection]}
   contentContainerStyle={{gap:spacing.sm,padding:spacing.md,paddingBottom:32}}
   ListHeaderComponent={<View style={{gap:spacing.sm}}>
  {<View style={{flexDirection:'row',alignItems:'center',gap:8,paddingRight:48}}>{onBack&&<Pressable accessibilityRole="button" accessibilityLabel="Back to SoulGolf Home" onPress={onBack} style={{minHeight:44,minWidth:44,justifyContent:'center'}}><Text style={{fontSize:28,color:colors.teal}}>‹</Text></Pressable>}<Text accessibilityRole="header" maxFontSizeMultiplier={1.15} style={{fontFamily:editorialFont,fontSize:22,lineHeight:28,color:premium.forest,flex:1,minWidth:0}}>Select a Course</Text></View>}
  <View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>
   {!inFavorites&&flow.browseVerifiedDirectory&&button('Known courses',flow.browseVerifiedDirectory)}
   {!inFavorites&&austriaEnabled&&button('Austria',browseAustria,state.busy)}
   {!inFavorites&&!!state.message&&button(details?'Hide course information':'Course information',()=>setDetails(!details))}
  </View>
  {!inFavorites&&details&&!!state.message&&<Text accessibilityLiveRegion="polite" style={{...typography.caption,color:colors.muted}}>{courseFeedback(state.message)}</Text>}
  <PremiumGolfHeader scenic compact/>
  {trialPreview}
  <View accessibilityRole="tablist" accessibilityLabel="Course selection" style={{flexDirection:'row',padding:4,borderRadius:24,backgroundColor:premium.surface,borderWidth:1,borderColor:premium.goldBorder}}>{tabs.map(([value,label])=><Pressable key={value} accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{selected:tab===value}} onPress={()=>{Keyboard.dismiss();if(value!==tab)setViewable([]);setTab(value);onTabChange?.(value);if(value==='near'){if(flow.refreshNearby)void flow.refreshNearby();else void flow.searchNearby();}}} style={{flex:1,minHeight:minimumTouch,alignItems:'center',justifyContent:'center',borderRadius:20,backgroundColor:tab===value?premium.forest:premium.surface}}><Text maxFontSizeMultiplier={1.3} style={{fontFamily:editorialFont,fontSize:16,color:tab===value?premium.surface:premium.forest}}>{label}</Text></Pressable>)}</View>
  {inFavorites&&favorites&&<View style={{gap:spacing.xs,paddingVertical:spacing.sm}}>
    <Text accessibilityRole="header" style={{...typography.section,color:premium.forest}}>Favorites ({favorites.courses.length}/{FAVORITE_COURSE_LIMIT})</Text>
    {!favorites.ready&&!favorites.message&&<Text style={{...typography.caption,color:colors.muted}}>Loading favorites…</Text>}
    {favorites.ready&&!favorites.courses.length&&<Text style={{...typography.body,color:colors.muted}}>
      Open a course and tap Save to Favorites to find it here.
    </Text>}
    {!!favorites.message&&<Text accessibilityLiveRegion="polite" style={{...typography.caption,color:colors.muted}}>{favorites.message}</Text>}
    {!favorites.ready&&!!favorites.message&&button('Retry Favorites',favorites.retry)}
    {!!state.candidateSelection&&<Text style={{...typography.caption,color:colors.muted}}>Choose the matching course to continue.</Text>}
  </View>}
  {tab==='recent'&&<View style={{padding:spacing.lg,gap:8}}><Text style={typography.section}>Recently played</Text><Text style={typography.body}>No recorded rounds yet.</Text></View>}
   {!inFavorites&&tab!=='recent'&&state.busy&&<ActivityIndicator size="small" color={premium.gold} accessibilityLabel="Finding courses"/>}{tab==='near'&&<Text accessibilityLiveRegion="polite" style={{...typography.caption,color:colors.muted,flexShrink:1,paddingVertical:4}}>{state.busy?'Finding nearby courses…':state.discoveryFallback?'Known courses · live discovery unavailable':'Approximate course distances'}</Text>}
  {tab==='browse'&&<View style={{gap:8}}>{[['Country code',country,setCountry],['Region',region,setRegion],['City',city,setCity],['Postal code',zip,setZip]] .map(([label,value,change])=><TextInput key={label as string} accessibilityLabel={label as string} placeholder={label as string} value={value as string} onChangeText={change as (value:string)=>void} autoCapitalize="characters" style={{...typography.body,minHeight:minimumTouch,padding:spacing.sm,backgroundColor:premium.surface,borderRadius:radii.control,borderWidth:1,borderColor:premium.goldBorder}}/>)}
   <TextInput accessibilityLabel="Course name" placeholder="Course name" returnKeyType="search" onSubmitEditing={submitBrowse} value={state.filters.courseName} onChangeText={courseName=>flow.edit({courseName})} style={{...typography.body,minHeight:minimumTouch,padding:spacing.sm,backgroundColor:premium.surface,borderRadius:radii.control,borderWidth:1,borderColor:premium.goldBorder}}/>
   {button('Search courses',submitBrowse,state.busy)}
   {!!browseError&&<Text accessibilityLiveRegion="polite" style={typography.caption}>{browseError}</Text>}<Text style={typography.caption}>Search by course, city, region or postal code. Availability depends on provider coverage.</Text></View>}
   {tab==='near'&&state.radiusAvailable&&<View style={{flexDirection:'row',flexWrap:'wrap',gap:6}}>{([5,10,25,50] as const).map(n=><Pressable key={n} accessibilityRole="button" accessibilityLabel={n+' mile radius'} accessibilityState={{selected:state.filters.radiusMiles===n}} onPress={()=>{if(flow.refreshNearby)void flow.refreshNearby(n);else{flow.edit({radiusMiles:n});void flow.searchNearby();}}} style={{minHeight:minimumTouch,minWidth:44,padding:8,justifyContent:'center',borderRadius:22,borderWidth:1,borderColor:premium.goldBorder,backgroundColor:state.filters.radiusMiles===n?premium.forest:premium.surface}}><Text maxFontSizeMultiplier={1.3} style={{fontSize:14,color:state.filters.radiusMiles===n?premium.surface:premium.forest}}>{n} mi</Text></Pressable>)}</View>}
   {!inFavorites&&tab!=='recent'&&!!state.searchError&&(state.results.length>0
    ? <Text accessibilityLiveRegion="polite" style={{...typography.caption,color:colors.muted}}>Showing directory results. {state.searchError}</Text>
    : <View accessibilityRole="alert" style={{padding:12,borderRadius:14,backgroundColor:premium.surface,borderWidth:1,borderColor:premium.goldBorder}}>
     <Text style={{...typography.body,color:colors.error}}>Course search could not complete.</Text>
     <Text style={typography.caption}>{state.searchError}</Text>
    </View>)}
  </View>} renderItem={({item:{course,group}})=>{
   const disabled=state.busy&&!state.searching;
   const candidateSelection=state.candidateSelection;
   const choices=group ? [...group.layouts.map(({course,names})=>({course,label:names.length===2?names.join(' → ')+' · 18 holes':names[0]+' Course'})),
    ...(group.overview?[{course:group.overview,label:'Club overview'}]:[])] : [];
   const candidateCourse=[course,...choices.map(choice=>choice.course)].find(item=>item.key===candidateSelection?.courseKey);
   const open=expanded===course.key||!!candidateCourse;
   const preview=(course:DiscoveryCourse)=>{Keyboard.dismiss();void flow.preview(course);};
   const openCourse=(course:DiscoveryCourse)=>inFavorites?favorites?.open(course):preview(course);
   return <View style={{padding:10,backgroundColor:premium.surface,borderRadius:18,borderWidth:1,borderColor:premium.goldBorder,boxShadow:premium.shadow}}>
    <Pressable accessibilityRole="button" accessibilityLabel={group?'Choose layout at '+group.name:inFavorites?'Open favorite '+course.name:(isAustriaBetaCourse(course)?'View course ':'View course map: ')+course.name}
     accessibilityState={{disabled,expanded:group?open:undefined}} disabled={disabled}
     onPress={()=>group?setExpanded(open?undefined:course.key):openCourse(course)}
     style={{flexDirection:'row',gap:12,alignItems:'center',minHeight:86}}>
     <CourseThumbnail course={course} active={visible.includes(course.key)} loadGeometry={loadGeometry} loadFavoriteArtwork={loadFavoriteArtwork}/>
     <View style={{flex:1,minWidth:0,gap:3}}>
      <Text numberOfLines={2} maxFontSizeMultiplier={1.2} style={{fontFamily:editorialFont,fontSize:18,lineHeight:23,fontWeight:'600',color:premium.forest}}>{group?.name??course.name}</Text>
      <Text style={{...typography.caption,color:colors.muted}}>{[course.city,course.state].filter(Boolean).join(', ')}{course.distanceMiles!==undefined?' · approx. '+course.distanceMiles.toFixed(1)+' mi':''}</Text>
      {group?<Text style={{...typography.caption,color:premium.goldText}}>Choose a layout</Text>:<>
       {!!course.discoveryNote&&<Text style={{...typography.caption,color:colors.muted}}>{course.discoveryNote}</Text>}
       {customerCourseAccess(course)&&<Text style={{...typography.caption,color:premium.goldText}}>{customerCourseAccess(course)}</Text>}
      </>}
     </View>
     <Text accessible={false} style={{fontSize:28,color:premium.goldText}}>{group&&open?'⌄':'›'}</Text>
    </Pressable>
    {inFavorites&&favorites&&<Pressable accessibilityRole="button" accessibilityLabel={'Remove '+course.name+' from Favorites'}
      disabled={favorites.saving} onPress={()=>favorites.remove(course)}
      style={{minHeight:minimumTouch,paddingHorizontal:spacing.sm,justifyContent:'center',alignSelf:'flex-end'}}>
     <Text style={{...typography.caption,color:premium.forest}}>Remove</Text>
    </Pressable>}
    {open&&choices.map(choice=><Pressable key={choice.course.key} accessibilityRole="button"
     disabled={disabled} onPress={()=>preview(choice.course)}
     style={{minHeight:minimumTouch,paddingHorizontal:spacing.sm,justifyContent:'center',borderTopWidth:1,borderColor:premium.goldBorder}}>
     <Text style={{...typography.body,color:premium.forest}}>{choice.label}</Text>
    </Pressable>)}
    {candidateSelection&&candidateCourse&&<View accessibilityRole="summary" style={{marginTop:8,gap:6}}>
     <Text style={{...typography.caption,color:premium.forest}}>Choose the matching provider course</Text>
     {candidateSelection.candidates.map(candidate=><Pressable key={candidate.publicId} accessibilityRole="button"
      accessibilityLabel={['Select '+candidate.name,candidate.city].filter(Boolean).join(', ')}
      onPress={()=>{void flow.chooseCourseCandidate?.(candidateCourse,candidate.publicId);}}
      style={{minHeight:minimumTouch,padding:10,justifyContent:'center',borderRadius:12,borderWidth:1,borderColor:premium.goldBorder,backgroundColor:premium.ivory}}>
      <Text style={{...typography.body,color:premium.forest}}>{candidate.name}</Text>
      <Text style={{...typography.caption,color:colors.muted}}>{[candidate.city,candidate.regionCode,candidate.countryCode,candidate.postalCode].filter(Boolean).join(' · ')}</Text>
     </Pressable>)}
    </View>}
   </View>;
  }} ListEmptyComponent={!inFavorites&&tab!=='recent'&&state.searched&&!state.searchError&&!state.busy&&!state.results.length?<Text>No matching courses found. Try another city or radius.</Text>:undefined}/>
 </View>;
}
