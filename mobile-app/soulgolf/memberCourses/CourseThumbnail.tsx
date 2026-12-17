import React,{useEffect,useMemo,useState} from 'react';
import {Image,View,useWindowDimensions} from 'react-native';
import type {DiscoveryCourse} from '../canonical/src/domain/teeTimes/types';
import {fairwayMapperCourseThumbnailLayout,fairwayMapperMemberGeometryLayout} from '../fairwaymapper/layout';
import type {FairwayMapperThumbnail} from '../fairwaymapper/memberGeometry';
import {CourseThumbnail as GeometryCourseThumbnail} from '../courseExplorer/courseExplorer';
import {directoryCourseGeometry} from '../courseExplorer/adapters';
import {RefinedFlag} from '../canonical/src/components/GolfGraphics';
import {golfPremium as premium} from '../satellite/premiumTheme';
import {PremiumCourseThumbnail} from '../satellite/PremiumCourseThumbnail';
import {GolfbertHoleThumbnail} from '../satellite/GolfbertHoleThumbnail';
import type {FavoriteArtworkLoader} from './favoriteCourseArtwork';
import {CourseSatelliteThumbnail} from '../satellite/CourseSatelliteThumbnail';
import {courseAreaCamera,discoveryCamera,type MapPoint} from '../satellite/model';
import {directoryCoursePreviewLocation} from '../fairwaymapper/directory';
import {readDirectoryOsmCourseCenter} from '../satellite/osmHoleLayouts';
export function CourseThumbnail({course,active,satelliteVisible=active,savedFavorite=false,ownerLayoutsAllowed=false,loadGeometry,loadFavoriteArtwork}:{course:DiscoveryCourse;active:boolean;satelliteVisible?:boolean;savedFavorite?:boolean;ownerLayoutsAllowed?:boolean;loadGeometry?:(course:DiscoveryCourse)=>Promise<FairwayMapperThumbnail|null>;loadFavoriteArtwork?:FavoriteArtworkLoader}){
  const {width:screenWidth}=useWindowDimensions();
  const width=Math.max(68,Math.min(90,Math.round(screenWidth*.22)));
  const height=Math.round(width*1.3);
  // Normal course cards may show reviewed, attributed FairwayMapper artwork;
  // this is independent of the owner-only detailed-map/diagnostic capability.
  const layout=fairwayMapperCourseThumbnailLayout(course);
  const courseCamera=discoveryCamera(course,width,height);
  const hasCourseCamera=courseCamera!==null;
  const identity=JSON.stringify([course.source,course.key,course.name,course.city,course.state,course.countryCode??course.course?.countryCode,course.course?.id,course.course?.osmRef]);
  const [remote,setRemote]=useState<{identity:string;value:FairwayMapperThumbnail}|null>(null);
  useEffect(()=>{let current=true;if(!active||!loadGeometry||(layout?.kind==='fairwaymapper-osm'&&layout.paths.has(1))){return()=>{current=false;};}
    void loadGeometry(course).then(value=>{if(current&&value)setRemote({identity,value});}).catch(()=>{});
    return()=>{current=false;};
  },[active,course,identity,layout,loadGeometry]);
  const geometry=remote?.identity===identity?remote.value:null;
  const [favorite,setFavorite]=useState<{course:DiscoveryCourse;loader:FavoriteArtworkLoader;artwork:Awaited<ReturnType<FavoriteArtworkLoader>>}>();
  const artwork=favorite?.course===course&&favorite.loader===loadFavoriteArtwork?favorite.artwork:null;
  const hasReviewedLayout=layout?.kind==='fairwaymapper-osm'&&layout.paths.has(1);
  useEffect(()=>{
    if(!active||!loadFavoriteArtwork||hasReviewedLayout||geometry?.scope==='hole-one'||artwork||hasCourseCamera)return;
    const controller=new AbortController();
    void loadFavoriteArtwork(course,controller.signal).then(artwork=>{
      if(artwork&&!controller.signal.aborted)setFavorite({course,loader:loadFavoriteArtwork,artwork});
    }).catch(()=>{});
    return()=>controller.abort();
  },[active,course,loadFavoriteArtwork,hasReviewedLayout,geometry,artwork,hasCourseCamera]);
  const directoryCenter=useMemo(()=>savedFavorite&&!hasCourseCamera?directoryCoursePreviewLocation(course):undefined,
    [savedFavorite,hasCourseCamera,course]);
  const [publicArea,setPublicArea]=useState<{course:DiscoveryCourse;center:MapPoint}>();
  const publicCenter=publicArea?.course===course?publicArea.center:undefined;
  useEffect(()=>{
    if(!savedFavorite||!satelliteVisible||hasCourseCamera||directoryCenter||publicCenter||
      hasReviewedLayout||geometry?.scope==='hole-one'||artwork?.kind==='reviewed'||artwork?.kind==='golfbert')return;
    let current=true;
    void readDirectoryOsmCourseCenter(course).then(center=>{
      if(current&&center)setPublicArea({course,center});
    }).catch(()=>{});
    return()=>{current=false;};
  },[savedFavorite,satelliteVisible,hasCourseCamera,directoryCenter,publicCenter,hasReviewedLayout,geometry,artwork,course]);
  // Use the same FairwayMapper perspective renderer as the Hole List. The old
  // course illustrator drew only OSM centerlines at directory-card size, which
  // appeared as a gold sketch or a generic flag even though surface geometry
  // was already available. Hole 1 is the reviewed representative card image.
  if(layout?.kind==='fairwaymapper-osm'&&layout.paths.has(1))return <PremiumCourseThumbnail layout={layout} hole={1} width={width} height={height}/>;
  if(geometry?.scope==='hole-one'){
    const remoteLayout=fairwayMapperMemberGeometryLayout(course,geometry,undefined,geometry.courseId);
    if(remoteLayout?.paths.has(1))return <PremiumCourseThumbnail layout={remoteLayout} hole={1} width={width} height={height}/>;
    const candidate=directoryCourseGeometry(course,layout)??{id:course.course?.id??course.key,name:course.name,city:course.city,state:course.state,holes:[],tees:[],source:course.source,demo:false};
    return <GeometryCourseThumbnail course={{...candidate,holes:[{number:1,features:[...geometry.features]}]}} width={width} height={height} holeNumber={1}/>;
  }
  if(artwork?.kind==='reviewed')return <Image source={artwork.image} resizeMode="cover" accessibilityRole="image"
    accessibilityLabel={course.name+' · Hole '+artwork.hole+' · '+artwork.attribution} style={{width,height,borderRadius:11}}/>;
  if(artwork?.kind==='golfbert')return <GolfbertHoleThumbnail data={artwork.preview} hole={1} loading={false} width={width} height={height}/>;
  const fallback=artwork?.kind==='osm'?<PremiumCourseThumbnail layout={artwork.layout} hole={artwork.hole} width={width} height={height}/>:<View accessible accessibilityRole="image" accessibilityLabel={course.name+' · course map unavailable'}
    style={{width,height,borderRadius:11,alignItems:'center',justifyContent:'center',backgroundColor:premium.surface}}>
    <RefinedFlag size={Math.round(width*.42)} color={premium.goldText}/>
  </View>;
  const mappedCenter=savedFavorite?(directoryCenter??publicCenter):undefined;
  const camera=courseCamera??(artwork?.kind==='satellite'?artwork.camera:null)??(mappedCenter?courseAreaCamera(mappedCenter):null);
  return satelliteVisible&&camera?<CourseSatelliteThumbnail name={course.name} camera={camera} width={width} height={height}
    fallback={fallback} locationAttribution={camera===courseCamera||artwork?.kind==='satellite'?undefined:'© OpenStreetMap contributors'}/>:fallback;
}
