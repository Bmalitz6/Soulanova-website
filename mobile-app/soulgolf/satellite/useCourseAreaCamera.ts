import {useEffect,useMemo,useState} from 'react';
import type {DiscoveryCourse} from '../canonical/src/domain/teeTimes/types';
import {identityName} from '../canonical/src/data/courseIdentity';
import {publicCourseId} from '../canonical/src/data/openGolf';
import {directoryCoursePreviewLocation} from '../fairwaymapper/directory';
import {memberOpenGolf} from '../memberOpenGolf';
import {courseAreaCamera,type MapPoint} from './model';
import {readDirectoryOsmCourseCenter} from './osmHoleLayouts';

type CourseAreaInput={
  enabled:boolean;
  course:DiscoveryCourse;
  scorecardLocation?:MapPoint;
};

export function useCourseAreaCamera({enabled,course,scorecardLocation}:CourseAreaInput){
  const listed=course.course;
  const areaCenter=useMemo(()=>{
    if(!enabled||listed?.demo)return undefined;
    return (listed?.locationSource?listed.location:undefined)??scorecardLocation??
      directoryCoursePreviewLocation(course);
  },[enabled,course,listed,scorecardLocation]);
  const savedId=course.source==='course-api'&&course.key.startsWith('course:')?course.key.slice(7):undefined;
  const id=savedId&&publicCourseId.test(savedId)?savedId:undefined;
  const scope=JSON.stringify([course.key,course.name,course.city,course.state,course.zip,course.countryCode]);
  const [restored,setRestored]=useState<{scope:string;point:MapPoint}>();
  const restoredCenter=restored?.scope===scope?restored.point:undefined;

  useEffect(()=>{
    if(!enabled||listed?.demo||areaCenter||restoredCenter)return;
    const controller=new AbortController();
    void (async()=>{
      let point:MapPoint|null|undefined;
      if(id){
        const result=await memberOpenGolf.detailForSavedCourse(course,controller.signal).catch(()=>null);
        if(result?.id===id&&identityName(result.name)===identityName(course.name)&&
          result.locationSource&&!result.demo)point=result.location;
      }
      if(!point&&!controller.signal.aborted){
        point=await readDirectoryOsmCourseCenter(course).catch(()=>null);
      }
      if(point&&!controller.signal.aborted)setRestored({scope,point});
    })();
    return()=>controller.abort();
  },[enabled,listed?.demo,course,id,areaCenter,restoredCenter,scope]);

  const center=enabled&&!listed?.demo?(areaCenter??restoredCenter):undefined;
  return useMemo(()=>{
    const camera=center&&courseAreaCamera(center);
    return camera?{...camera,zoom:14}:null;
  },[center]);
}
