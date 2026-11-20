import type {NormalizedCompleteCourse} from '../completeCourse/associationV2/complete-course-normalize.mjs';
type NormalizedTeeCard=NormalizedCompleteCourse['teeCards'][number];
// Owner explicitly confirmed these scorecard yard totals and units at20:28ET Nov19.
// Presentation review ONLY for this already received Stony snapshot. Signed provider
// normalized bytes/unit flags remain unchanged; no inference for another course/source.
export const stonyScorecardUnitReview={publicId:'2XS4FGGP',originalFetchedAt:1795130336364,unit:'yards' as const,evidenceRef:'OWNER-STONY-TEE-YARDS-20261119-2028',totals:{Blue:6548,White:6148,Red:5504} as Readonly<Record<string,number>>};
export function ownerReviewedPairDistance(n:NormalizedCompleteCourse,front:NormalizedTeeCard,back:NormalizedTeeCard,originalFetchedAt?:number):number|null{
 const review=stonyScorecardUnitReview,color=front.teeColorType;
 if(n.publicId!==review.publicId||originalFetchedAt!==review.originalFetchedAt||!color||back.teeColorType!==color||!Object.hasOwn(review.totals,color))return null;
 const values=[...front.holes,...back.holes].map(h=>h.facts.publishedDistance?.value),total=values.reduce<number>((sum,v)=>sum+(v??0),0),cardTotal=(front.publishedDistance?.value??NaN)+(back.publishedDistance?.value??NaN);
 return values.length===18&&values.every(v=>typeof v==='number'&&Number.isFinite(v)&&v>0)&&total===cardTotal&&total===review.totals[color]?total:null;
}
