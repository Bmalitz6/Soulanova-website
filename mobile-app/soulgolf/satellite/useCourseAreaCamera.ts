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
  course?:DiscoveryCourse;
  courseId?:string;
  courseName?:string;
  scorecardLocation?:MapPoint;
};

export function useCourseAreaCamera({enabled,course,courseId,courseName,scorecardLocation}:CourseAreaInput){
  const listed=course?.course;
  const areaCenter=useMemo(()=>{
    if(!enabled||listed?.demo)return undefined;
    return (listed?.locationSource?listed.location:undefined)??scorecardLocation??
      (course?directoryCoursePreviewLocation(course):undefined);
  },[enabled,course,listed,scorecardLocation]);
  const savedId=course?.source==='course-api'&&course.key.startsWith('course:')?course.key.slice(7):courseId;
  const id=savedId&&publicCourseId.test(savedId)?savedId:undefined;
  const expectedName=course?.name??courseName;
  const scope=JSON.stringify([course?.key,id,expectedName,course?.city,course?.state,course?.zip,course?.countryCode]);
  const [restored,setRestored]=useState<{scope:string;point:MapPoint}>();
  const restoredCenter=restored?.scope===scope?restored.point:undefined;

  useEffect(()=>{
    if(!enabled||listed?.demo||areaCenter||restoredCenter||(!course&&!id))return;
    const controller=new AbortController();
    void (async()=>{
      let point:MapPoint|null|undefined;
      if(id){
        const result=await (course
          ? memberOpenGolf.detailForSavedCourse(course,controller.signal)
          : memberOpenGolf.detail(id,controller.signal)).catch(()=>null);
        if(result?.id===id&&expectedName&&identityName(result.name)===identityName(expectedName)&&
          result.locationSource&&!result.demo)point=result.location;
      }
      if(!point&&course&&!controller.signal.aborted){
        point=await readDirectoryOsmCourseCenter(course).catch(()=>null);
      }
      if(point&&!controller.signal.aborted)setRestored({scope,point});
    })();
    return()=>controller.abort();
  },[enabled,listed?.demo,course,id,expectedName,areaCenter,restoredCenter,scope]);

  const center=enabled&&!listed?.demo?(areaCenter??restoredCenter):undefined;
  return useMemo(()=>{
    const camera=center&&courseAreaCamera(center);
    return camera?{...camera,zoom:14}:null;
  },[center]);
}
