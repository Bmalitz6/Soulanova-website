import type{BookingLink}from'../../domain/teeTimes/types.ts';
import type{Course}from'../../domain/types.ts';
import{identityName}from'../courseIdentity.ts';
// Human-reviewed published links only. Never infer booking URLs from course/provider IDs.
export const bookingLinks:readonly BookingLink[]=[
 {key:'otterkill',names:['Otterkill Country Club','Otterkill Golf & Country Club','The Country Club at Otterkill'],name:'The Country Club at Otterkill',city:'Campbell Hall',state:'NY',zip:'10916',url:'https://foreupsoftware.com/index.php/booking/20203',officialSource:'https://www.otterkillgolf.com/',verifiedOn:'2026-11-12',access:'members',note:'Official site links Member Login & Tee Times. Membership/access may be required.',accessNote:'Private club · member booking restrictions apply.',registration:{url:'https://foreupsoftware.com/index.php/booking/20203',kind:'login-page',instructions:'On the official booking login, choose Sign up for free or Register. If unavailable, contact the club.',officialSource:'https://foreupsoftware.com/index.php/booking/20203',verifiedOn:'2026-11-16'},phone:{e164:'+18454272020',display:'845-427-2020',department:'club',officialSource:'https://www.otterkillgolf.com/contact-us/',verifiedOn:'2026-11-16'}},
 {key:'mccann',names:['McCann Memorial Golf Course'],name:'McCann Memorial Golf Course',city:'Poughkeepsie',state:'NY',zip:'12603',url:'https://mccann.cps.golf/onlineresweb/auth/verify-email?returnUrl=/search-teetime',officialSource:'https://www.mccanngolfcourse.com/',verifiedOn:'2026-11-12',access:'public',note:'Official reservation link redirects to account/email verification. Confirm access and times on the site.',accessNote:'Public course · confirm availability and course requirements.',phone:{e164:'+18454713917',display:'845-471-3917',department:'pro-shop',officialSource:'https://www.mccanngolfcourse.com/contact-us',verifiedOn:'2026-11-16'}},
 // Official link publication verified; destination returned 403 to research access.
 {key:'college-hill',names:['College Hill Golf Course'],name:'College Hill Golf Course',city:'Poughkeepsie',state:'NY',zip:'12601',url:'https://secure.east.prophetservices.com/CollegeHillV3/Account/nLogOn?IsRequseLogin=True',officialSource:'https://www.mccanngolfcourse.com/college-hill-golf-course',verifiedOn:'2026-11-12',access:'public',note:'Official course page publishes this reservation portal. Account access may be required.',accessNote:'External reservation portal · confirm booking eligibility with the course.',phone:{e164:'+18454869112',display:'845-486-9112',department:'course',officialSource:'https://www.mccanngolfcourse.com/college-hill-golf-course',verifiedOn:'2026-11-16'}},
 {key:'stony-ford',names:['Stony Ford Golf Course'],name:'Stony Ford Golf Course',city:'Campbell Hall',searchLocalities:['Montgomery'],addressAliases:[{city:'Montgomery',zip:'12549'}],state:'NY',zip:'10916',url:'https://www.chronogolf.com/club/stony-ford-golf-course',officialSource:'https://www.orangecountyny.gov/1636/Stony-Ford-Hickory-Hill-Golf-Tee-Times',verifiedOn:'2026-11-16',access:'public',note:'County-listed public-course booking destination. Check current times, rates and course policies in Chronogolf.',accessNote:'Public course · booking eligibility and availability are set by the course.',registration:{label:'Create a Booking Account',url:'https://www.chronogolf.com/club/stony-ford-golf-course',kind:'login-page',instructions:'In Chronogolf’s golfer menu, choose Sign up (not the Ad Center signup). Use your existing Chronogolf login if you have one. Email verification is required; an account does not guarantee a tee time.',officialSource:'https://support.chronogolf.com/hc/en-ca/articles/360000217859-Registering-for-an-account',verifiedOn:'2026-11-16'},phone:{e164:'+18454574949',display:'845-457-4949',department:'course',officialSource:'https://www.chronogolf.com/club/stony-ford-golf-course',verifiedOn:'2026-11-16'}},
 {key:'scotts-corners',names:["Scott's Corners Golf Course",'Scotts Corners Golf Course',"Scott's Corner Golf Course"],
  name:"Scott's Corners Golf Course",city:'Montgomery',state:'NY',zip:'12549',
  officialSource:'https://scottscornersgolfcoursemontgomeryny.com/',verifiedOn:'2026-12-09',access:'public',
  note:'Call the course to ask for a tee time.',
  phone:{e164:'+18454579141',display:'845-457-9141',department:'course',officialSource:'https://scottscornersgolfcoursemontgomeryny.com/',verifiedOn:'2026-12-09'}},
 {key:'blue-hill',names:['Blue Hill Golf Course','Blue Hill Golf Club','Pines Woodland At Blue Hill Golf Course','Woodland Lakeside At Blue Hill Golf Course','Lakeside Pines At Blue Hill Golf Course'],
  name:'Blue Hill Golf Course',city:'Pearl River',searchLocalities:['Orangetown'],state:'NY',zip:'10965',
  url:'https://www.chronogolf.com/club/blue-hill-golf-club',officialSource:'https://www.orangetown.com/parks/',verifiedOn:'2026-12-09',access:'public',
  note:'Check public booking and permit requirements with the course.',
  phone:{e164:'+18457352094',display:'845-735-2094',department:'pro-shop',officialSource:'https://www.orangetown.com/wp-content/uploads/2023/05/Orangetown-Summer-Recreation-Program-Brochure-2023-1.pdf#page=18',verifiedOn:'2026-12-09'}}

];
export function matchedBooking(course:Course):BookingLink|undefined{
 if(course.demo)return;
 const state=identityName(course.state);const candidates=bookingLinks.filter(b=>b.names.some(n=>identityName(n)===identityName(course.name))&&['ny','newyork','usny'].includes(state)&&[b.city,...(b.searchLocalities??[])].some(city=>identityName(city)===identityName(course.city))&&(!course.postalCode||course.postalCode.slice(0,5)===b.zip||b.addressAliases?.some(alias=>identityName(alias.city)===identityName(course.city)&&alias.zip===course.postalCode?.slice(0,5))));
 return candidates.length===1?candidates[0]:undefined;
}
export function verifiedBookingURL(key:string,url:string){const record=bookingLinks.find(b=>b.key===key);if(!record||url!==record.url)throw Error('No verified reservation link is available for this course.');const u=new URL(url);if(u.protocol!=='https:'||u.username||u.password)throw Error('Invalid external reservation link.');return record.url;}
export class BookingHandoffError extends Error {
 constructor(public readonly stage:'validation'|'browser'|'dialer'){super(stage==='validation'?'Reservation link validation failed in SoulGolf. No browser was opened.':stage==='dialer'?'Your device could not open the Phone app. No call was placed.':'Your device could not hand this link to a browser. The reservation website was not verified; this is not evidence that it is down.');this.name='BookingHandoffError';}
}
export async function openVerifiedBooking(key:string,url:string,open:(url:string)=>Promise<unknown>){
 let approved:string;try{approved=verifiedBookingURL(key,url);}catch{throw new BookingHandoffError('validation');}
 try{await open(approved);}catch{throw new BookingHandoffError('browser');}
 return{status:'external-page-opened' as const,bookingConfirmed:false as const};
}

// Separate allowlists for account navigation and dialing; never trust search-result websites/phones.
export function verifiedRegistrationURL(key:string,url:string){
 const record=bookingLinks.find(b=>b.key===key)?.registration;
 if(!record||record.url!==url)throw new BookingHandoffError('validation');
 const u=new URL(url);if(u.protocol!=='https:'||u.username||u.password)throw new BookingHandoffError('validation');return record.url;
}
export async function openVerifiedRegistration(key:string,url:string,open:(url:string)=>Promise<unknown>){
 const approved=verifiedRegistrationURL(key,url);try{await open(approved);}catch{throw new BookingHandoffError('browser');}
 return{status:'external-account-page-opened' as const,accountCreated:false as const};
}
export function verifiedPhoneURL(key:string,e164:string){
 const phone=bookingLinks.find(b=>b.key===key)?.phone;
 if(!phone||phone.e164!==e164||!/^\+1[2-9]\d{2}[2-9]\d{6}$/.test(e164))throw new BookingHandoffError('validation');return 'tel:'+phone.e164;
}
export async function openVerifiedPhone(key:string,e164:string,open:(url:string)=>Promise<unknown>){
 const approved=verifiedPhoneURL(key,e164);try{await open(approved);}catch{throw new BookingHandoffError('dialer');}
 return{status:'phone-handoff' as const,callConfirmed:false as const};
}
