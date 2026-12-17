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
import {ownerLayoutCamera} from '../satellite/ownerExportLayout';
import {orientedHoleViewport} from '../satellite/holeViewport';
import {golfbertFramingStart} from '../satellite/golfbertPreview';
import {courseAreaCamera,discoveryCamera,type MapPoint} from '../satellite/model';
import {directoryCoursePreviewLocation} from '../fairwaymapper/directory';
import {readDirectoryOsmCourseCenter} from '../satellite/osmHoleLayouts';
import {memberOpenGolf} from '../memberOpenGolf';
export function CourseThumbnail({course,active,satelliteVisible=active,savedFavorite=false,ownerLayoutsAllowed=false,loadGeometry,loadFavoriteArtwork}:{course:DiscoveryCourse;active:boolean;satelliteVisible?:boolean;savedFavorite?:boolean;ownerLayoutsAllowed?:boolean;loadGeometry?:(course:DiscoveryCourse)=>Promise<FairwayMapperThumbnail|null>;loadFavoriteArtwork?:FavoriteArtworkLoader}){
  const {width:screenWidth}=useWindowDimensions();
  const width=Math.max(68,Math.min(90,Math.round(screenWidth*.22)));
  const height=Math.round(width*1.3);
  // Normal course cards may show reviewed, attributed FairwayMapper artwork;
  // this is independent of the owner-only detailed-map/diagnostic capability.
  const layout=useMemo(()=>fairwayMapperCourseThumbnailLayout(course),[course]);
  const courseCamera=useMemo(()=>discoveryCamera(course,width,height),[course,width,height]);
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
      hasReviewedLayout||geometry?.scope==='hole-one'||artwork)return;
    const controller=new AbortController();
    void (async()=>{
      const directory=await readDirectoryOsmCourseCenter(course).catch(()=>null);
      if(controller.signal.aborted)return;
      // The saved key identifies public directory results. The provider also
      // verifies the restored course name and locality before we use its center.
      const confirmed=directory??(await memberOpenGolf.detailForSavedCourse(course,controller.signal).catch(()=>null))?.location;
      if(confirmed&&!controller.signal.aborted)setPublicArea({course,center:confirmed});
    })();
    return()=>controller.abort();
  },[savedFavorite,satelliteVisible,hasCourseCamera,directoryCenter,publicCenter,hasReviewedLayout,geometry,artwork,course]);
  const remoteLayout=geometry?.scope==='hole-one'
    ? fairwayMapperMemberGeometryLayout(course,geometry,undefined,geometry.courseId) : null;
  const knownLayout=layout?.paths.has(1)?layout:remoteLayout?.paths.has(1)?remoteLayout:null;
  const publicLayout=artwork?.kind==='osm'?artwork.layout:null;
  const mappedLayout=knownLayout??publicLayout;
  const mappedHole=knownLayout?1:artwork?.kind==='osm'?artwork.hole:undefined;
  const golfbert=artwork?.kind==='golfbert'?artwork.preview:null;
  const mappedCenter=savedFavorite?(directoryCenter??publicCenter):undefined;

  const satellite=useMemo(()=>{
    if(!satelliteVisible||artwork?.kind==='reviewed')return null;
    const mappedCamera=mappedHole&&ownerLayoutCamera(mappedLayout,mappedHole,width,height,true);
    if(mappedCamera)return {camera:mappedCamera,hole:mappedHole,credit:'© OpenStreetMap contributors'};
    if(golfbert){
      const start=golfbertFramingStart(golfbert,0);
      const extent=golfbert.polygons.filter(polygon=>!polygon.key.startsWith('Water')).flatMap(polygon=>polygon.points);
      const camera=start&&orientedHoleViewport([start,golfbert.green],width,height,'vertical',
        {top:12,right:8,bottom:16,left:8},extent)?.camera;
      if(camera)return {camera,hole:1,credit:'Golfbert'};
    }
    if(courseCamera)return {camera:courseCamera,
      credit:course.course?.source.includes('OpenStreetMap')?'© OpenStreetMap contributors':undefined};
    if(artwork?.kind==='satellite')return {camera:artwork.camera};
    const directoryCamera=mappedCenter&&courseAreaCamera(mappedCenter);
    return directoryCamera?{camera:directoryCamera,credit:'© OpenStreetMap contributors'}:null;
  },[satelliteVisible,artwork,mappedHole,mappedLayout,width,height,golfbert,courseCamera,course.course?.source,mappedCenter]);

  let preview:React.ReactNode;
  if(artwork?.kind==='reviewed'){
    preview=<Image source={artwork.image} resizeMode="cover" accessibilityRole="image"
      accessibilityLabel={course.name+' · Hole '+artwork.hole+' · '+artwork.attribution} style={{width,height}}/>;
  }else{
    let fallback:React.ReactNode;
    if(mappedLayout&&mappedHole){
      fallback=<PremiumCourseThumbnail layout={mappedLayout} hole={mappedHole} width={width} height={height}/>;
    }else if(golfbert){
      fallback=<GolfbertHoleThumbnail data={golfbert} hole={1} loading={false} width={width} height={height}/>;
    }else if(geometry?.scope==='hole-one'){
      const candidate=directoryCourseGeometry(course,layout)??{
        id:course.course?.id??course.key,name:course.name,city:course.city,state:course.state,
        holes:[],tees:[],source:course.source,demo:false,
      };
      fallback=<GeometryCourseThumbnail course={{...candidate,holes:[{number:1,features:[...geometry.features]}]}}
        width={width} height={height} holeNumber={1}/>;
    }else{
      fallback=<View accessible accessibilityRole="image" accessibilityLabel={course.name+' · course map unavailable'}
        style={{width,height,alignItems:'center',justifyContent:'center'}}>
        <RefinedFlag size={Math.round(width*.36)} color={premium.goldText}/>
      </View>;
    }
    preview=satellite?<CourseSatelliteThumbnail name={course.name} camera={satellite.camera} width={width} height={height}
      hole={satellite.hole} fallback={fallback} locationAttribution={satellite.credit}/>:fallback;
  }

  return <View testID="course-thumbnail-frame" style={{width,height,flexShrink:0,borderRadius:11,
    overflow:'hidden',backgroundColor:premium.ivory}}>
    {preview}
    <View pointerEvents="none" style={{position:'absolute',inset:0,borderRadius:11,borderWidth:1.5,borderColor:premium.goldBorder}}/>
  </View>;
}
