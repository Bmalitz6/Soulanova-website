import bindings from './contracts/reviewed-directory-bindings.json';
import courses from './contracts/reviewed-course-identities.json';
import {bookingLinks,matchedBooking} from '../canonical/src/data/teeTimes/bookingLinks';
import {identityName} from '../canonical/src/data/courseIdentity';
import type {DiscoveryCourse} from '../canonical/src/domain/teeTimes/types';
import type {Course} from '../canonical/src/domain/types';
export type DirectoryBinding=Readonly<{publicId:string;sourceProvider:'SoulanovaVerifiedDirectory';sourceCourseId:string;evidenceRef:string;reviewed:true}>;
type ReviewedCourseIdentity={identityReview:{displayName:string;approvedNames:string[];approvedLocalities:string[];regionCode:string;countryCode:string;approvedAddresses:string[];osmIdentity?:{type:'node'|'way'|'relation';id:number}};bounds:{west:number;east:number;south:number;north:number}};
const reviewedCourse=(publicId:string)=>(courses as Record<string,ReviewedCourseIdentity>)[publicId];

/**
 * Resolve only a course record that matches the human-reviewed official
 * directory identity. This is used to join independent directory rows; it
 * does not grant licensed-data access or course permission.
 */
export function reviewedDirectoryPublicIdForCourseRecord(course:Course):string|null{
 if(course.demo)return null;
 const booking=matchedBooking(course);if(!booking)return null;
 const sourceKey=`directory:${booking.key}`,entry=Object.values(bindings).find(v=>v.sourceCourseId===sourceKey);
 if(!entry||entry.sourceCourseId!==sourceKey)return null;
 const trusted=reviewedCourse(entry.publicId);if(!trusted)return null;const review=trusted.identityReview;
 if(!review.approvedNames.some(n=>identityName(n)===identityName(course.name)))return null;
 if(!review.approvedLocalities.some(n=>identityName(n)===identityName(course.city)))return null;
 if(!(identityName(course.state)===identityName(review.regionCode)||(review.regionCode==='NY'&&['newyork','usny'].includes(identityName(course.state)))))return null;
 if(course.postalCode&&course.postalCode.slice(0,5)!==bookingLinks.find(v=>v.key===booking.key)?.zip)return null;
 if(course.address&&!review.approvedAddresses.some(a=>identityName(course.address!).startsWith(identityName(a))))return null;
 const exactReviewedOSM=!!course.osmRef&&!!review.osmIdentity&&course.osmRef.type===review.osmIdentity.type&&course.osmRef.id===review.osmIdentity.id;
 const p=course.location,b=trusted.bounds,inside=!!p&&Number.isFinite(p.latitude)&&Number.isFinite(p.longitude)&&p.latitude>=b.south&&p.latitude<=b.north&&p.longitude>=b.west&&p.longitude<=b.east;
 // The exact reviewed OSM identity or the official postal/locality binding
 // is sufficient to join a provider directory location that uses another
 // approved locality label. Geometry rendering remains source-ref bound.
 if(!inside&&!exactReviewedOSM&&course.postalCode?.slice(0,5)!==bookingLinks.find(v=>v.key===booking.key)?.zip)return null;
 return entry.publicId;
}
// Explicit reviewed directory-key association, not a guessed OpenGolf UUID or a live-provider claim.
export function reviewedDirectoryBinding(course:DiscoveryCourse):DirectoryBinding|null{
 if(course.course?.demo||!['verified-directory','course-api'].includes(course.source))return null;
 // Some live discovery adapters omit the optional booking field even when the
 // underlying provider record exactly matches our reviewed course directory.
 // Recompute only through the existing exact name/locality/postcode matcher;
 // never infer a FairwayMapper identity from a fuzzy course name.
 const record=course.course;
 const booking=course.booking??(record&&typeof record.name==='string'&&typeof record.state==='string'&&typeof record.city==='string'?matchedBooking(record):undefined);
 if(!booking)return null;
 const key=course.source==='verified-directory'?course.key:'directory:'+booking.key;
 const entry=Object.values(bindings).find(v=>v.sourceCourseId===key),official=bookingLinks.find(v=>'directory:'+v.key===key);
 if(!entry||!official||booking.key!==official.key||booking.url!==official.url)return null;
 const trusted=reviewedCourse(entry.publicId);if(!trusted)return null;const review=trusted.identityReview;
 if(typeof course.name!=='string'||typeof course.state!=='string'||(course.city!=null&&typeof course.city!=='string'))return null;
 if(!review.approvedNames.some(n=>identityName(n)===identityName(course.name))||(course.city?.trim()&&!review.approvedLocalities.some(n=>identityName(n)===identityName(course.city)))||!(identityName(course.state)===identityName(review.regionCode)||(review.regionCode==='NY'&&['newyork','usny'].includes(identityName(course.state)))))return null;
 const zip=course.zip??course.course?.postalCode;if(zip!=null&&(typeof zip!=='string'||(zip!==''&&zip.slice(0,5)!==official.zip)))return null;
 const address=course.course?.address;if(address!=null&&(typeof address!=='string'||(address!==''&&!review.approvedAddresses.some(a=>identityName(address).startsWith(identityName(a))))))return null;
 const p=course.course?.location,b=trusted.bounds,reviewedOSM=review.osmIdentity,exactMergedSource=!!course.course?.osmRef&&!!reviewedOSM&&course.course.osmRef.type===reviewedOSM.type&&course.course.osmRef.id===reviewedOSM.id;
 if(course.course?.osmRef&&reviewedOSM&&(course.course.osmRef.type!==reviewedOSM.type||course.course.osmRef.id!==reviewedOSM.id))return null;
 if(p&&(!Number.isFinite(p.latitude)||!Number.isFinite(p.longitude)||p.latitude<b.south||p.latitude>b.north||p.longitude<b.west||p.longitude>b.east)&&!exactMergedSource)return null;
 return entry as DirectoryBinding;
}
