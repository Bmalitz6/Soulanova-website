// Pure offline/caller-authorized projection; creates no authority, cache or acquisition.
// An explicit two-card choice is not a provider-certified tee-family association.
import {selectNormalizedCompleteHole} from '../completeCourse/associationV2/complete-course-normalize.mjs';
export function composeExplicitNineSelections(course,{courseId,frontTeeId,backTeeId}={}){
 const find=id=>course?.teeCards?.filter(c=>c.courseId===courseId&&c.teeId===id)??[],front=find(frontTeeId),back=find(backTeeId);
 if(frontTeeId===backTeeId||front.length!==1||back.length!==1)throw Error('EXPLICIT_DISTINCT_NINE_CARD_IDS_REQUIRED');
 const exact=(card,start)=>card.declaredRows===9&&card.holes.length===9&&new Set(card.holes.map(h=>h.holeId)).size===9&&Array.from({length:9},(_,i)=>start+i).every(n=>card.holes.filter(h=>h.canonicalHoleNumber===n).length===1);
 if(!exact(front[0],1)||!exact(back[0],10)||new Set([...front[0].holes,...back[0].holes].map(h=>h.holeId)).size!==18)throw Error('EXACT_DISJOINT_CANONICAL_NINES_REQUIRED');
 const holes=Array.from({length:18},(_,i)=>{const teeId=i<9?frontTeeId:backTeeId,h=selectNormalizedCompleteHole(course,i+1,{courseId,teeId});if(!h?.selectedTeeRow)throw Error('EXACT_SELECTED_TEE_HOLE_REQUIRED');return h;});
 return {schemaVersion:'soulgolf.explicit-nine-selection.v1',publicId:course.publicId,courseId,selectionProvenance:'explicit-two-card-choice',providerCertifiedTeeFamily:false,front:front[0],back:back[0],holes,combinedRating:null,combinedSlope:null,published18Distance:null,authorityProvided:false};
}
