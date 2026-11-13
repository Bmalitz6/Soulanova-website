/** Active member-facing lineup. Historical workout categories remain unchanged. */
export const APPROVED_PROGRAMS = [
  {title:'SoulWalk',subtitle:'Find your pace. Enjoy the journey.',tag:'WALKING & CARDIO',image:'walk',screen:'walk'},
  {title:'SoulStrength',subtitle:'Grow stronger every day.',tag:'STRENGTH & MOBILITY',image:'strength',screen:'strength'},
  {title:'SoulFuel',subtitle:'Nourish your body. Enjoy your food.',tag:'FOOD & NUTRITION',image:'fuel',screen:'fuel'},
  {title:'Tai Chi',subtitle:'Balance your body and mind.',tag:'MINDFUL MOVEMENT',image:'tai',screen:'taichi'},
  {title:'Yoga',subtitle:'Build balance, breathe and move.',tag:'YOGA',image:'yoga',screen:null},
  {title:'Stretching',subtitle:'Make space for gentle mobility.',tag:'MOBILITY',image:null,screen:'stretching'},
  {title:'Meditation',subtitle:'Make space for calm.',tag:'MINDFULNESS',image:'meditation',screen:'meditation'},
] as const;
export function findApprovedProgram(title:string){return APPROVED_PROGRAMS.find(program=>program.title===title);}
