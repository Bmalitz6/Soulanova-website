// Soulanova premium visual language. No identity, storage, permissions or playback behavior.
export const colors = Object.freeze({
  canvas:'#F7F8F5', surface:'#FFFFFF', ink:'#173238', teal:'#086B63', forest:'#123C35',
  muted:'#52685D', line:'#DCE6DF',controlBorder:'#7E9388', mist:'#E7F0EB', gold:'#9A783E', onDark:'#F5F8F3',
  dark:'#0B211F', darkSurface:'#173A34', error:'#9B3030', blue:'#395B70', plum:'#74576B',
});
export const spacing = Object.freeze({xs:4,sm:8,md:12,lg:16,xl:20,xxl:24,section:32});
export const radii = Object.freeze({control:14,card:20,hero:24,pill:999});
export const typography = Object.freeze({
  title:{fontSize:26,lineHeight:33,fontWeight:'500' as const},
  section:{fontSize:20,lineHeight:27,fontWeight:'600' as const},
  body:{fontSize:14,lineHeight:21},caption:{fontSize:12,lineHeight:18},
  action:{fontSize:14,lineHeight:20,fontWeight:'700' as const},
  eyebrow:{fontSize:10,lineHeight:15,fontWeight:'700' as const,letterSpacing:1.5},
});
export const minimumTouch = 44;
