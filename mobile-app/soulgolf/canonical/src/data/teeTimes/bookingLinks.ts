import type{BookingLink}from'../../domain/teeTimes/types.ts';
import type{Course}from'../../domain/types.ts';
import{identityName}from'../courseIdentity.ts';
// Human-reviewed published links only. Never infer booking URLs from course/provider IDs.
export const bookingLinks:readonly BookingLink[]=[
 {key:'otterkill',names:['Otterkill Country Club','Otterkill Golf & Country Club','The Country Club at Otterkill'],name:'The Country Club at Otterkill',city:'Campbell Hall',state:'NY',zip:'10916',url:'https://foreupsoftware.com/index.php/booking/20203',officialSource:'https://www.otterkillgolf.com/',verifiedOn:'2026-11-12',access:'members',note:'Official site links Member Login & Tee Times. Membership/access may be required.'},
 {key:'mccann',names:['McCann Memorial Golf Course'],name:'McCann Memorial Golf Course',city:'Poughkeepsie',state:'NY',zip:'12603',url:'https://mccann.cps.golf/onlineresweb/auth/verify-email?returnUrl=/search-teetime',officialSource:'https://www.mccanngolfcourse.com/',verifiedOn:'2026-11-12',access:'public',note:'Official reservation link redirects to account/email verification. Confirm access and times on the site.'},
 // Official link publication verified; destination returned 403 to research access.
 {key:'college-hill',names:['College Hill Golf Course'],name:'College Hill Golf Course',city:'Poughkeepsie',state:'NY',zip:'12601',url:'https://secure.east.prophetservices.com/CollegeHillV3/Account/nLogOn?IsRequseLogin=True',officialSource:'https://www.mccanngolfcourse.com/college-hill-golf-course',verifiedOn:'2026-11-12',access:'public',note:'Official course page publishes this reservation portal. Account access may be required.'}
];
export function matchedBooking(course:Course):BookingLink|undefined{
 if(course.demo)return;
 const state=identityName(course.state);const candidates=bookingLinks.filter(b=>b.names.some(n=>identityName(n)===identityName(course.name))&&['ny','newyork','usny'].includes(state)&&identityName(b.city)===identityName(course.city)&&(!course.postalCode||course.postalCode.slice(0,5)===b.zip));
 return candidates.length===1?candidates[0]:undefined;
}
export function verifiedBookingURL(key:string,url:string){const record=bookingLinks.find(b=>b.key===key);if(!record||url!==record.url)throw Error('No verified reservation link is available for this course.');const u=new URL(url);if(u.protocol!=='https:'||u.username||u.password)throw Error('Invalid external reservation link.');return record.url;}
export class BookingHandoffError extends Error {
 constructor(public readonly stage:'validation'|'browser'){super(stage==='validation'?'Reservation link validation failed in SoulGolf. No browser was opened.':'Your device could not hand this link to a browser. The reservation website was not verified; this is not evidence that it is down.');this.name='BookingHandoffError';}
}
export async function openVerifiedBooking(key:string,url:string,open:(url:string)=>Promise<unknown>){
 let approved:string;try{approved=verifiedBookingURL(key,url);}catch{throw new BookingHandoffError('validation');}
 try{await open(approved);}catch{throw new BookingHandoffError('browser');}
 return{status:'external-page-opened' as const,bookingConfirmed:false as const};
}
