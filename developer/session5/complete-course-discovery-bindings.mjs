// Reviewed local course identities, not invented OpenGolf IDs or course coordinates.
// Owner supplied the exact STRACKA PublicIds; existing official booking directory supplies stable local keys.
const binding=(publicId,sourceCourseId)=>Object.freeze({sourceProvider:'SoulanovaVerifiedDirectory',sourceCourseId,publicId,evidenceRef:'SESSION5-OWNER-DIRECTORY-COURSE-IDENTITY-20261119',reviewed:true});
export const COMPLETE_DIRECTORY_BINDINGS=Object.freeze({
 '2FYFPX7Z':binding('2FYFPX7Z','directory:otterkill'),
 '2XS4FGGP':binding('2XS4FGGP','directory:stony-ford')
});
export function completeDiscoverySourceAllowed(publicId,association,membershipRule){
 if(association?.sourceProvider==='OpenGolf')return true; // Existing signed discovery-ID validation still applies.
 const expected=Object.hasOwn(COMPLETE_DIRECTORY_BINDINGS,publicId??'')?COMPLETE_DIRECTORY_BINDINGS[publicId]:null;
 return membershipRule==='reviewed-course-root-partial-scorecards-v3'&&expected!==null&&['sourceProvider','sourceCourseId','publicId','evidenceRef','reviewed'].every(k=>association?.[k]===expected[k]);
}
export const DIRECTORY_UNSUPPORTED_NATIVE_COMMITS=Object.freeze([
 '1c61256e1a7017d334d60d651712d0054278c05e','932e9faa0c010b333ddca80506efcc57ad047bd7',
 '6f270a8bdcf176b78bb401079e28f8bca794ebfd','416725757dda2eed8e7a773fd928275a2585aaf2'
]);
