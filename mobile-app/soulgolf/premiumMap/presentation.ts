// Technical transaction details remain in the internal flow snapshot, never echoed into member copy.
export function courseFeedback(message:string):string{
  if(!message)return '';
  if(/GOLF_COURSE_|display failed|source outlines are unavailable|geometry/i.test(message))return 'The course map could not be displayed. No repeat download was made.';
  if(/already used|already attempted|already been used|request started|request attempted/i.test(message))return 'This course download has already been attempted. No repeat download will be made.';
  if(/location|permission|GPS/i.test(message)&&!/course identities supplied/i.test(message))return 'Location is unavailable. You can search by city or ZIP instead.';
  if(/sign in|member session|member.*changed/i.test(message))return 'Sign in again to view course maps.';
  if(/course identities supplied/i.test(message))return 'Choose a course below to view its available map.';
  if(/enter a city|ZIP or course name/i.test(message))return 'Enter a city, ZIP or course name.';
  if(/background|session ended/i.test(message))return 'Your course-map session has ended.';
  if(/received.*reopen/i.test(message))return 'Course received. You can reopen it while this map session remains available.';
  return 'Course maps are unavailable right now. No repeat download was made.';
}
