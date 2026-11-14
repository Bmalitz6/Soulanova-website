import {Platform} from 'react-native';
import type {TextStyle,ViewStyle,ImageStyle} from 'react-native';
import {colors,radii,typography,minimumTouch} from './tokens';
export const displayFont = Platform.OS === 'ios' ? 'Georgia' : 'serif';
export const roleStyles = {
  canvas:{backgroundColor:colors.canvas},
  title:{...typography.title,fontFamily:displayFont,color:colors.ink},
  section:{...typography.section,color:colors.ink},
  body:{...typography.body,color:colors.muted},
  caption:{...typography.caption,color:colors.muted},
  eyebrow:{...typography.eyebrow,color:colors.teal},
  surface:{backgroundColor:colors.surface,borderRadius:radii.card,borderColor:colors.line,borderWidth:1},
  softSurface:{backgroundColor:colors.mist,borderRadius:radii.card,borderColor:colors.line,borderWidth:1},
  primary:{minHeight:minimumTouch,borderRadius:radii.control,backgroundColor:colors.teal,justifyContent:'center'},
  secondary:{minHeight:minimumTouch,borderRadius:radii.control,backgroundColor:colors.surface,borderColor:colors.line,borderWidth:1,justifyContent:'center'},
  primaryText:{...typography.action,color:'#FFFFFF'},
  secondaryText:{...typography.action,color:colors.teal},
  back:{minHeight:minimumTouch,justifyContent:'center'},
  backLabel:{...typography.action,color:colors.teal},
  backLink:{...typography.action,color:colors.teal,paddingVertical:12,marginBottom:8},
  input:{minHeight:minimumTouch,borderRadius:radii.control,borderColor:colors.controlBorder,backgroundColor:colors.surface,fontSize:16,lineHeight:22,color:colors.ink},
  tab:{minHeight:minimumTouch,borderRadius:radii.control,justifyContent:'center'},
} satisfies Record<string,TextStyle|ViewStyle>;
export type StyleRole = keyof typeof roleStyles;
// Explicit per-screen roles: retain layout, margins, media dimensions and state styles.
// No global color replacement; errors, disabled/selected states and dark players stay intact.
export function premiumStyles<T extends Record<string,TextStyle|ViewStyle|ImageStyle>>(styles:T,roles:Partial<Record<keyof T,StyleRole>>):T {
  const next={...styles};
  for(const key of Object.keys(roles) as (keyof T)[]) {
    const role=roles[key];
    if(role)next[key]={...styles[key],...roleStyles[role]} as T[keyof T];
  }
  return next;
}
