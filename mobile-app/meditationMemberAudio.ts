import type {MeditationAudioResolver} from './MeditationScreen';
import {memberProgramMediaConfigured,readMemberProgramMedia,validateMemberProgramURL} from './memberProgramMedia';

export const resolveMemberMeditationAudio:MeditationAudioResolver|undefined=memberProgramMediaConfigured
  ?async (lesson,memberId)=>{
    const data=await readMemberProgramMedia(memberId,{
      program:'meditation',voice:lesson.voiceFile,ocean:lesson.oceanFile,
    });
    return {
      voiceURL:validateMemberProgramURL(data.voiceURL,'meditation',lesson.voiceFile),
      oceanURL:validateMemberProgramURL(data.oceanURL,'meditation',lesson.oceanFile),
      expiresAt:data.expiresAt,
    };
  }:undefined;
