import {identityName} from '../canonical/src/data/courseIdentity';
import {normalizeUSStateCode} from '../canonical/src/data/courseDirectory';
import type {Course} from '../canonical/src/domain/types';

export const clubScorecardAttribution='Published scorecard';

// Numeric facts transcribed from the club's printable Stewart nine, linked
// on its current scorecard page. The printed tee totals independently match
// the directory's Stewart tee records. No map geometry or imagery is included.
const clubCards=[{
 id:'1a020ce0-aa76-456d-b984-bb689b413e46',
 name:'Thistle Golf Club Stewart Course',
 city:'Sunset Beach',
 state:'NC',
 attribution:'Thistle Golf Club · Stewart scorecard',
 sourceURL:'https://www.thistlegolf.com/wp-content/uploads/sites/8089/2021/04/Thistle-Scorecard-Inside.pdf',
 pars:[4,4,3,5,3,5,4,4,3],
 tees:[
  {name:'Thistle',group:'male',totalYards:3351,yards:[378,404,193,543,200,545,434,443,211]},
  {name:'Blue',group:'male',totalYards:3168,yards:[347,394,178,515,186,520,424,411,193]},
  {name:'White',group:'male',totalYards:2894,yards:[317,343,156,475,166,486,397,377,177]},
  {name:'Gold',group:'male',totalYards:2583,yards:[271,328,139,459,122,420,366,315,163]},
  {name:'Red',group:'female',totalYards:2179,yards:[232,243,99,412,90,388,335,270,110]},
 ],
 strokeIndices:{male:[9,7,6,2,8,5,1,3,4],female:[9,6,5,3,8,7,2,4,1]},
}] as const;

export function reviewedClubScorecard(course:Course){
 if(course.demo||!course.source.startsWith('OpenGolfAPI / '))return null;
 const card=clubCards.find(entry=>entry.id===course.id&&identityName(entry.name)===identityName(course.name)&&
  identityName(entry.city)===identityName(course.city)&&entry.state===normalizeUSStateCode(course.state)&&
  (!course.holeCount||course.holeCount===entry.pars.length));
 if(!card)return null;
 return {
  id:card.id,provider:'ClubScorecard' as const,attribution:card.attribution,sourceURL:card.sourceURL,location:course.location,
  tees:card.tees.map(tee=>({
   group:tee.group,name:tee.name,totalYards:tee.totalYards,courseRating:null,slopeRating:null,
   holes:card.pars.map((par,index)=>({number:index+1,par,yards:tee.yards[index],
    handicap:card.strokeIndices[tee.group][index]})),
  })),
 };
}
