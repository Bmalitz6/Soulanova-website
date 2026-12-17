import React from 'react';
import {Text} from 'react-native';
import {PremiumHoleThumbnailArtwork} from '../satellite/PremiumCourseThumbnail';
import {golfPremium as premium} from '../satellite/premiumTheme';

const canvas={width:100,height:130};
const variants=[
  [
    {kind:'water_hazard',d:'M0 0 H70 C60 13 47 14 38 28 C27 43 23 55 9 60 L0 59 Z'},
    {kind:'fairway',d:'M43 112 C32 103 33 92 30 80 C26 68 31 57 43 54 C53 51 59 42 61 34 C67 28 76 33 76 40 C77 52 69 58 63 66 C56 76 59 86 54 100 C52 108 49 112 43 112 Z'},
    {kind:'green',d:'M63 30 C57 28 56 23 61 19 C67 14 74 11 82 15 C90 20 83 27 77 31 C73 34 66 34 63 30 Z'},
    {kind:'bunker',d:'M82 40 C78 37 81 32 86 32 C92 34 89 40 93 43 C91 47 86 46 82 40 Z'},
    {kind:'bunker',d:'M48 77 Q55 75 58 80 Q58 87 51 89 Q46 86 48 77 Z'},
    {kind:'tee',d:'M42 117 Q48 114 53 119 Q54 124 46 124 Q40 124 42 117 Z'},
  ],
  [
    {kind:'water_hazard',d:'M100 55 C86 54 81 59 83 69 C86 78 80 84 75 93 C69 103 80 112 100 110 Z'},
    {kind:'fairway',d:'M39 113 C35 107 40 99 49 91 C59 81 69 74 65 65 C61 56 44 59 33 51 C24 45 25 36 34 31 C38 32 45 37 50 40 C60 45 75 42 79 51 C85 65 75 77 66 86 L47 112 Q42 116 39 113 Z'},
    {kind:'green',d:'M25 30 Q18 28 20 21 Q24 14 32 15 Q39 15 41 20 Q41 29 32 31 Z'},
    {kind:'bunker',d:'M19 39 Q14 36 16 33 Q20 30 26 36 Q25 42 19 39 Z'},
    {kind:'bunker',d:'M52 50 Q56 45 61 49 Q63 53 57 56 Q51 56 52 50 Z'},
    {kind:'tee',d:'M36 116 Q42 113 46 119 Q45 124 37 124 Q32 121 36 116 Z'},
  ],
  [
    {kind:'fairway',d:'M60 112 C55 105 56 96 49 90 C43 85 29 86 25 76 C18 60 27 52 34 45 C41 39 42 32 53 31 C60 33 63 39 59 47 C55 55 47 57 45 66 C47 75 56 75 63 80 C74 88 74 102 68 111 Q64 117 60 112 Z'},
    {kind:'green',d:'M53 30 C48 26 49 22 53 17 C62 10 70 11 76 17 C80 22 76 28 67 31 Q57 34 53 30 Z'},
    {kind:'bunker',d:'M38 34 Q33 32 34 27 Q39 22 44 24 Q45 28 42 32 Z'},
    {kind:'bunker',d:'M62 52 Q64 48 70 49 Q76 54 72 61 Q67 64 63 61 Q59 58 62 52 Z'},
    {kind:'bunker',d:'M26 85 Q19 83 18 89 Q21 94 29 96 Q37 95 31 90 Z'},
    {kind:'tee',d:'M60 118 Q65 115 72 119 Q73 124 65 124 Q58 124 60 118 Z'},
  ],
  [
    {kind:'water_hazard',d:'M0 85 C12 75 16 77 23 86 C30 93 21 101 31 109 C40 117 36 127 29 130 H0 Z'},
    {kind:'fairway',d:'M48 111 C44 103 47 95 48 88 C50 75 40 71 44 61 C48 50 53 48 54 37 C56 31 65 31 70 36 C77 46 67 54 65 63 C61 71 69 77 67 89 C65 101 61 108 54 113 Q51 117 48 111 Z'},
    {kind:'green',d:'M53 28 C47 25 51 18 57 16 C66 12 72 14 76 20 C78 25 73 31 65 31 Q57 33 53 28 Z'},
    {kind:'bunker',d:'M75 34 Q78 29 85 32 Q90 38 82 41 Q76 41 75 34 Z'},
    {kind:'bunker',d:'M36 69 Q32 66 30 70 Q27 76 34 81 Q39 83 43 77 Q41 72 36 69 Z'},
    {kind:'tee',d:'M46 118 Q52 115 57 118 Q60 123 54 124 Q47 125 46 118 Z'},
  ],
] as const;

export function CourseCardIllustration({courseKey,courseName,width,height,holeNumber}:{
  courseKey:string;courseName:string;width:number;height:number;holeNumber?:number;
}){
  // Pick a stable decorative drawing. These shapes have no geographic coordinates.
  const key=holeNumber===undefined?courseKey:`${courseKey}:${holeNumber}`;
  const label=holeNumber===undefined?`${courseName} · Decorative course illustration`
    :`${courseName} · Hole ${holeNumber} · Decorative hole illustration`;
  let hash=0;
  for(const character of key)hash=(Math.imul(hash,31)+character.codePointAt(0)!)>>>0;
  const variant=hash%variants.length;
  const shapes=variants[variant].map((shape,index)=>({...shape,key:String(index)}));
  return <>
    <PremiumHoleThumbnailArtwork testID={holeNumber===undefined?'decorative-course-thumbnail':`decorative-hole-thumbnail-${holeNumber}`}
      width={width} height={height} canvas={canvas} shapes={shapes} accessibilityLabel={label}/>
    <Text accessible={false} maxFontSizeMultiplier={1.25}
      style={{position:'absolute',left:2,right:2,bottom:3,color:premium.surface,
        fontSize:8,lineHeight:11,textAlign:'center',fontWeight:'600',backgroundColor:'#254337D9',borderRadius:4}}>
      Illustration
    </Text>
  </>;
}
