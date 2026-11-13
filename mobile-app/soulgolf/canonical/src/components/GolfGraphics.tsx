import React from 'react';
import {View} from 'react-native';
import Svg, { Circle, Ellipse, Path, Rect, G } from 'react-native-svg';
// Original SoulGolf vector artwork, CC0. Decorative illustrations never represent real hole geometry.
export function GolfIcon({ kind, size = 24, color = '#153F35' }: { kind: 'flag' | 'green' | 'ball' | 'club' | 'bag' | 'score' | 'history' | 'gps' | 'back' | 'watch' | 'settings' | 'chart'; size?: number; color?: string }) {
  if(kind==='flag'||kind==='green')return <RefinedFlag size={size} color={color}/>;
  return <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
    {kind === 'ball' && <><Circle cx="12" cy="11" r="8" /><Circle cx="9" cy="8" r=".6" /><Circle cx="14" cy="7" r=".6" /><Circle cx="16" cy="12" r=".6" /><Circle cx="11" cy="13" r=".6" /><Path d="M6 22h12" /></>}
    {kind === 'club' && <><Path d="M16 2L8 17l-3-1c-3-1-4 3-1 4l5 2 4-7M15 3l3 1" /></>}
    {kind === 'bag' && <><Path d="M7 9h10l1 11c0 1-2 2-6 2s-6-1-6-2L7 9ZM9 9L7 2h4M14 9l3-7h3M8 13h8M10 17h4" /></>}
    {kind === 'score' && <><Rect x="4" y="3" width="16" height="19" rx="2" /><Path d="M4 9h16M10 9v13M4 15h16M8 6h8M14 12h2M14 18h2" /></>}
    {kind === 'history' && <><Path d="M4 7a9 9 0 1 1-1 8M3 3v5h5M12 7v6l4 2" /></>}
    {kind === 'gps' && <><Circle cx="12" cy="12" r="7" /><Circle cx="12" cy="12" r="2" /><Path d="M12 1v4M12 19v4M1 12h4M19 12h4" /></>}
    {kind === 'back' && <Path d="M15 5l-7 7 7 7" />}
    {kind === 'settings' && <><Circle cx="12" cy="12" r="7"/><Circle cx="12" cy="12" r="2.5"/><Path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/></>}
    {kind === 'chart' && <><Path d="M4 3v17h17M7 15l4-5 4 2 5-7"/><Circle cx="11" cy="10" r="1"/><Circle cx="20" cy="5" r="1"/></>}
    {kind === 'watch' && <><Rect x="6" y="6" width="12" height="12" rx="4" /><Path d="M9 1h6l1 5M9 23h6l1-5M12 9v4h3" /></>}
  </Svg>;
}
export function FairwayArt({ compact = false }: { compact?: boolean }) {
  return <Svg width="100%" height={compact ? 78 : 130} viewBox="0 0 340 130" accessibilityLabel="Decorative golf illustration; not a real course map">
    <Rect width="340" height="130" rx="8" fill="#ECEDE0" />
    <Path d="M0 92C66 35 98 73 163 53S257 25 340 44M0 107C63 50 99 88 164 68S260 40 340 59M0 123C63 66 99 104 165 84S260 56 340 75" fill="none" stroke="#CDD4C0" strokeWidth="1" />
    <Path d="M130 130C121 99 162 89 171 63S158 22 195 14C242 5 261 36 237 58S211 98 227 130Z" fill="#C2CFB5" />
    <Path d="M150 130C145 96 180 83 186 61" stroke="#A6B79B" strokeWidth="1" fill="none" />
    <Ellipse cx="204" cy="40" rx="29" ry="17" fill="#739078" /><Ellipse cx="206" cy="43" rx="4" ry="1.5" fill="#153F35" />
    <G transform="translate(195,6)"><RefinedFlag size={38}/></G>
    <Path d="M241 55c14-11 23-2 16 8s-24 10-16-8ZM142 98c-13-9-22 0-17 8s22 2 17-8Z" fill="#E2D5B8" />
    <Circle cx="174" cy="115" r="3" fill="#fff" stroke="#839178" strokeWidth=".6" />
  </Svg>;
}
export function CourseMedallion(){return <View accessible accessibilityLabel="Course image unavailable; decorative flag emblem" style={{width:56,height:64,borderRadius:10,backgroundColor:'#E9EDE1',justifyContent:'center',alignItems:'center'}}><RefinedFlag size={37}/></View>;}

export function RefinedFlag({size=24,color='#153F35'}:{size?:number;color?:string}){return <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.35} strokeLinecap="round" strokeLinejoin="round"><Path d="M8 20V3c4-2 6 3 11 1v8c-5 2-7-3-11-1"/><Path d="M6 17c-5 1-5 5 6 5 8 0 11-3 5-5"/><Circle cx="8" cy="20" r=".9" fill={color}/></Svg>;}
