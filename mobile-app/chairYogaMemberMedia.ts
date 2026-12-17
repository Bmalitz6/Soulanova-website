import {memberProgramMediaConfigured,readMemberProgramMedia,validateMemberProgramURL} from './memberProgramMedia';

export const chairYogaMemberMediaConfigured=memberProgramMediaConfigured;

export async function readChairYogaMemberMedia(memberId:string,movementId:string,pass:number){
  const data=await readMemberProgramMedia(memberId,{program:'chair-yoga',movementId,pass});
  return {
    videoURL:validateMemberProgramURL(data.videoURL,'chair-yoga',movementId+'.mp4'),
    narrationURL:data.narrationURL===null?null:
      validateMemberProgramURL(data.narrationURL,'chair-yoga','.mp3',false),
  };
}
