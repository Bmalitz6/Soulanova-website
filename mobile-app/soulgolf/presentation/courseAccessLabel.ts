import type {DiscoveryCourse} from '../canonical/src/domain/teeTimes/types';
import {matchedBooking} from '../canonical/src/data/teeTimes/bookingLinks';
// Customer label only. Keep raw provenance/classification/booking eligibility separate in Details.
// No category is inferred from a course name, a par-3 layout, a resort or an absent/conflicting type.
export function customerCourseAccess(course:DiscoveryCourse):'Public'|'Private'|null{
 const official=typeof course.name==='string'&&typeof course.city==='string'&&typeof course.state==='string'&&course.city&&course.state?matchedBooking({...course.course,id:course.course?.id??course.key,name:course.name,city:course.city,state:course.state,postalCode:course.zip,holes:[],tees:[],demo:false,source:course.source}):undefined;
 if(official?.access==='members')return'Private';if(official?.access==='public')return'Public';
 const report=course.providerAccess;if(report?.status!=='reported')return null;
 return report.kind==='private'?'Private':report.kind==='public'||report.kind==='municipal'?'Public':null;
}
