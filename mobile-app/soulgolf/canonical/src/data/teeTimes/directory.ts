// Reuses the original vetted directory. No network, GPS, provider calls or storage.
import {bookingLinks} from './bookingLinks';
import {validateCourseDiscoveryFilters} from '../../domain/teeTimes/types';
import type {DiscoveryResult,TeeCourseDiscoveryProvider,TeeFilters} from '../../domain/teeTimes/types';
export const directoryDiscovery:TeeCourseDiscoveryProvider={
 id:'verified-directory-only',
 directory():DiscoveryResult{return{courses:bookingLinks.map(booking=>({key:'directory:'+booking.key,name:booking.name,city:booking.city,state:booking.state,zip:booking.zip,booking,source:'verified-directory'})),note:'Official reservation links only. Live discovery, availability, prices and radius matching are not connected.'};},
 async search(filters:TeeFilters,signal?:AbortSignal){
  validateCourseDiscoveryFilters(filters);if(signal?.aborted)throw Error('Search cancelled.');
  const result=this.directory(),name=filters.courseName.trim().toLowerCase(),place=filters.location.trim().toLowerCase();
  return{...result,courses:result.courses.filter(c=>(!name||c.booking!.names.some(n=>n.toLowerCase().includes(name)))&&(!place||c.zip===place||`${c.city}, ${c.state}`.toLowerCase()===place))};
 }
};
