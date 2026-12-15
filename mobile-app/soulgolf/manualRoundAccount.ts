import {fieldRoundHoleCount,type FieldRound} from './fieldRound';

export function manualRoundAccountPayload(round:FieldRound) {
  if(round.publicId)return null;
  const deleted=!!round.deletion;
  const holeCount=fieldRoundHoleCount(round);
  const scores=round.holes.slice(0,holeCount).filter(hole=>hole.strokes!==null).map(hole=>({
    hole:hole.number,strokes:hole.strokes,putts:hole.putts,puttFeet:hole.puttFeet,
    teeClubId:hole.teeClubId,fairway:hole.fairway,penalties:hole.penalties,bunkerShots:hole.bunkerShots,
  }));
  if(!scores.length&&!deleted)return null;
  return {
    p_round_id:round.id,p_modified_at_ms:Date.parse(round.updatedAt),p_deleted:deleted,
    p_scorecard:deleted?{scores:[]}:{courseName:round.courseName,startedAt:round.startedAt,
      completedAt:round.completedAt,holeCount,scores},
  };
}

export type ManualRoundAccountWriter=(round:FieldRound,isCurrent:()=>boolean)=>Promise<boolean>;
