import type{CourseAccessReport}from'../../data/teeTimes/courseAccess';
import type{Course}from'../types.ts';
export type TeeFilters={location:string;countryCode?:string;courseName:string;date:string;golfers:number;timeRange:'any'|'morning'|'afternoon'|'evening';radiusMiles:5|10|25|50;maxPrice?:number};
export type BookingLink={key:string;names:string[];name:string;city:string;state:string;zip:string;url?:string;officialSource:string;verifiedOn:string;access:'public'|'members';note:string;searchLocalities?:string[];addressAliases?:{city:string;zip:string}[];registration?:{label?:'Create a Course Account'|'Create a Booking Account';url:string;kind:'direct'|'login-page';instructions:string;officialSource:string;verifiedOn:string};phone?:{e164:string;display:string;department:'pro-shop'|'club'|'course';officialSource:string;verifiedOn:string};accessNote?:string};
export type DiscoveryCourse={key:string;name:string;city:string;state:string;zip?:string;countryCode?:string;discoveryCountryCode?:string;providerAccess?:CourseAccessReport;course?:Course;booking?:BookingLink;distanceMiles?:number;discoveryNote?:string;source:'course-api'|'verified-directory'};
export type DiscoveryResult={courses:DiscoveryCourse[];note:string;nextOffset?:number;availability?:'live'|'fallback';failure?:string};
export interface TeeCourseDiscoveryProvider{readonly id:string;search(filters:TeeFilters,signal?:AbortSignal,offset?:number):Promise<DiscoveryResult>;listNearby?(filters:TeeFilters,origin:{latitude:number;longitude:number},signal?:AbortSignal):Promise<DiscoveryResult>;searchNearby?(filters:TeeFilters,origin:{latitude:number;longitude:number},signal?:AbortSignal):Promise<DiscoveryResult>;directory():DiscoveryResult;fallback?(filters:TeeFilters,origin?:{latitude:number;longitude:number},failure?:string):DiscoveryResult;clearRetained?():void;}
export type TeeOffer={providerId:string;courseId:string;startsAt:string;timeZone:string;playersAvailable:number;price?:{amount:number;currency:string;basis:'per-player'|'total';feesIncluded:boolean};observedAt:string;reservationUrl:string};
export interface TeeAvailabilityProvider{readonly id:string;readonly capabilities:{liveAvailability:boolean;pricing:boolean};search(filters:TeeFilters,courseIds:string[],signal?:AbortSignal):Promise<{status:'not-connected';reason:string}|{status:'available';offers:TeeOffer[];fetchedAt:string}>;}
export function localDate(now=new Date()){return `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`;}
export function initialFilters():TeeFilters{return{location:'',countryCode:'US',courseName:'',date:localDate(),golfers:1,timeRange:'any',radiusMiles:25};}
export function validateFilters(f:TeeFilters,now=new Date()){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(f.date))throw Error('Enter a date as YYYY-MM-DD.');
 const[y,m,d]=f.date.split('-').map(Number),date=new Date(y,m-1,d);
 if(date.getFullYear()!==y||date.getMonth()!==m-1||date.getDate()!==d||f.date<localDate(now))throw Error('Choose a valid date today or later.');
 if(!Number.isInteger(f.golfers)||f.golfers<1||f.golfers>4)throw Error('Choose 1–4 golfers.');
 if(![5,10,25,50].includes(f.radiusMiles)||!['any','morning','afternoon','evening'].includes(f.timeRange))throw Error('Choose a supported radius and preferred time.');
 if(f.maxPrice!==undefined)throw Error('Price filtering requires verified live pricing; it is not connected.');
 const place=f.location.trim();if(!place&&!f.courseName.trim())throw Error('Enter a location or course name.');
 if(place&&(place.length>200||/[\u0000-\u001f]/.test(place)))throw Error('Enter a shorter location or course name.');
 if(f.countryCode!==undefined&&!/^[A-Za-z]{2}$/.test(f.countryCode.trim()))throw Error('Enter a two-letter country code.');
}
/** Nearby/course discovery is independent of a tee-booking date. Use the current
 * local date only for the legacy shared validator; preserve the member's date
 * preference for any later availability lookup. */
export function validateCourseDiscoveryFilters(f:TeeFilters,now=new Date()){
 validateFilters({...f,date:localDate(now)},now);
}
