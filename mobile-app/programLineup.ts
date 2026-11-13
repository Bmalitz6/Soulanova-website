/** Active member-facing lineup. Historical workout categories remain unchanged. */
const chairYogaPreviewEnabled = typeof __DEV__ !== 'undefined' && __DEV__ && process.env.EXPO_PUBLIC_SOULANOVA_CHAIR_YOGA_MOBILE_PREVIEW === 'true';
export const APPROVED_PROGRAMS = [
  {title:'SoulWalk',subtitle:'Find your pace. Enjoy the journey.',tag:'WALKING & CARDIO',image:'walk',screen:'walk'},
  {title:'SoulStrength',subtitle:'Grow stronger every day.',tag:'STRENGTH & MOBILITY',image:'strength',screen:'strength'},
  {title:'SoulFuel',subtitle:'Nourish your body. Enjoy your food.',tag:'FOOD & NUTRITION',image:'fuel',screen:'fuel'},
  {title:'Tai Chi',subtitle:'Balance your body and mind.',tag:'MINDFUL MOVEMENT',image:'tai',screen:'taichi'},
  {title:'Yoga',subtitle:'Build balance, breathe and move.',tag:'YOGA',image:'yoga',screen:null},
  {title:'Stretching',subtitle:'Make space for gentle mobility.',tag:'MOBILITY',image:null,screen:'stretching'},
  ...(chairYogaPreviewEnabled ? [{title:'Chair Yoga with Miriam',subtitle:'Three levels · guided chair-supported movement.',tag:'CHAIR YOGA · DEVELOPMENT PREVIEW',image:'yoga',screen:'chairYoga'}] as const : []),
  {title:'Meditation',subtitle:'Make space for calm.',tag:'MINDFULNESS',image:'meditation',screen:'meditation'},
] as const;
export function findApprovedProgram(title:string){return APPROVED_PROGRAMS.find(program=>program.title===title);}
