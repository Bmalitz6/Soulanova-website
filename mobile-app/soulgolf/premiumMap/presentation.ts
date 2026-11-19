// Technical transaction details remain in the internal flow snapshot, never echoed into member copy.
export function courseFeedback(message:string):string{
  if(!message)return '';
  if(/request started/i.test(message))return 'Adding available course information. Satellite viewing remains available.';
  if(/already used|already attempted|already been used|request attempted/i.test(message))return 'Detailed hole data was already requested. Satellite imagery remains available. No repeat download was made.';
  if(/GOLF_COURSE_|display failed|source outlines are unavailable|geometry/i.test(message))return 'Detailed hole data could not be displayed. Satellite imagery remains available.';
  if(/location|permission|GPS/i.test(message)&&!/course identities supplied/i.test(message))return 'Location is unavailable. You can search by city or ZIP instead.';
  if(/sign in|member session|member.*changed/i.test(message))return 'Sign in again to view course maps.';
  if(/course identities supplied/i.test(message))return 'Choose a course below to view its available map.';
  if(/enter a city|ZIP or course name/i.test(message))return 'Enter a city, ZIP or course name.';
  if(/background|session ended/i.test(message))return 'Detailed hole data has cleared. Satellite imagery remains available.';
  if(/received.*reopen/i.test(message))return 'Course received. You can reopen it while this map session remains available.';
  return 'Detailed hole data is unavailable. Satellite imagery remains available. No repeat download was made.';
}
