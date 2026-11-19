import React,{useState} from 'react';
import type {DiscoveryCourse} from '../canonical/src/domain/teeTimes/types';
import type {CourseMapSession} from '../memberCourses/flow';
import {CourseHoleList} from './CourseHoleList';
import {SatelliteCourseScreen} from './SatelliteCourseScreen';
export function CourseExperience({course,map,onBack,loading=false,message=''}:{course:DiscoveryCourse;map:CourseMapSession|null;onBack:()=>void;loading?:boolean;message?:string}){
 const [choice,setChoice]=useState<{key:string;scope:CourseMapSession|null;panel:'list'|'hole'|'overview'}>(()=>({key:course.key,scope:map,panel:'list'}));
 const panel=choice.key===course.key&&choice.scope===map?choice.panel:'list',choose=(value:typeof panel)=>setChoice({key:course.key,scope:map,panel:value});
 if(panel==='list')return <CourseHoleList course={course} map={map} loading={loading} onBack={onBack} onOverview={()=>choose('overview')} onHole={n=>{if(map?.selectHole(n))choose('hole');}}/>;
 return <SatelliteCourseScreen key={panel} course={course} map={map} loading={loading} message={message} initialMode={panel==='overview'?'overview':'hole'} onBack={()=>choose('list')} backLabel="Back to Hole List"/>;
}
