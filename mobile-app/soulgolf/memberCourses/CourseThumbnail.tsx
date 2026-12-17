import React,{useEffect,useMemo,useState} from 'react';
import {View,useWindowDimensions} from 'react-native';
import type {DiscoveryCourse} from '../canonical/src/domain/teeTimes/types';
import {fairwayMapperCourseThumbnailLayout,fairwayMapperMemberGeometryLayout} from '../fairwaymapper/layout';
import type {FairwayMapperThumbnail} from '../fairwaymapper/memberGeometry';
import type {OwnerExportLayout} from '../satellite/ownerExportLayout';
import {golfPremium as premium} from '../satellite/premiumTheme';
import {PremiumCourseThumbnail} from '../satellite/PremiumCourseThumbnail';
import {GolfbertHoleThumbnail} from '../satellite/GolfbertHoleThumbnail';
import type {FavoriteArtworkLoader} from './favoriteCourseArtwork';
import {CourseCardIllustration} from './CourseCardIllustration';

function hasHoleArtwork(layout:OwnerExportLayout|null):layout is OwnerExportLayout {
  return !!layout?.paths.has(1)&&!!layout.context?.get(1)?.some(shape=>shape.kind==='fairway'||shape.kind==='green');
}

export function CourseThumbnail({course,active,loadGeometry,loadFavoriteArtwork}:{
  course:DiscoveryCourse;active:boolean;
  loadGeometry?:(course:DiscoveryCourse)=>Promise<FairwayMapperThumbnail|null>;
  loadFavoriteArtwork?:FavoriteArtworkLoader;
}){
  const {width:screenWidth}=useWindowDimensions();
  const width=Math.max(68,Math.min(90,Math.round(screenWidth*.22)));
  const height=Math.round(width*1.3);
  const layout=useMemo(()=>fairwayMapperCourseThumbnailLayout(course),[course]);
  const identity=JSON.stringify([course.source,course.key,course.name,course.city,course.state,
    course.zip,course.countryCode??course.course?.countryCode,course.course?.id,course.course?.osmRef]);
  const [remote,setRemote]=useState<{course:DiscoveryCourse;identity:string;value:FairwayMapperThumbnail}|null>(null);
  useEffect(()=>{
    if(!active||!loadGeometry||hasHoleArtwork(layout))return;
    let current=true;
    void loadGeometry(course).then(value=>{
      if(current&&value)setRemote({course,identity,value});
    }).catch(()=>{});
    return()=>{current=false;};
  },[active,course,identity,layout,loadGeometry]);
  const geometry=remote?.course===course&&remote.identity===identity?remote.value:null;
  const remoteLayout=geometry?.scope==='hole-one'
    ? fairwayMapperMemberGeometryLayout(course,geometry,undefined,geometry.courseId) : null;
  const knownLayout=hasHoleArtwork(layout)?layout:hasHoleArtwork(remoteLayout)?remoteLayout:null;

  const [savedArt,setSavedArt]=useState<{course:DiscoveryCourse;loader:FavoriteArtworkLoader;art:Awaited<ReturnType<FavoriteArtworkLoader>>}>();
  const art=savedArt?.course===course&&savedArt.loader===loadFavoriteArtwork?savedArt.art:null;
  useEffect(()=>{
    if(!active||!loadFavoriteArtwork||art||hasHoleArtwork(layout)||geometry?.scope==='hole-one'||course.course?.location)return;
    const controller=new AbortController();
    void loadFavoriteArtwork(course,controller.signal).then(artwork=>{
      if(artwork&&!controller.signal.aborted)setSavedArt({course,loader:loadFavoriteArtwork,art:artwork});
    }).catch(()=>{});
    return()=>controller.abort();
  },[active,course,loadFavoriteArtwork,layout,geometry,art]);
  const golfbert=art?.kind==='golfbert'&&art.preview.polygons.some(shape=>shape.key.startsWith('Fairway'))?art.preview:null;

  return <View testID="course-thumbnail-frame" style={{width,height,flexShrink:0,borderRadius:11,
    overflow:'hidden',backgroundColor:premium.ivory}}>
    {knownLayout?<PremiumCourseThumbnail layout={knownLayout} hole={1} width={width} height={height}/>:
      golfbert?<GolfbertHoleThumbnail data={golfbert} hole={1} loading={false} width={width} height={height}/>:
      <CourseCardIllustration courseKey={course.key} courseName={course.name} width={width} height={height}/>}
  </View>;
}
