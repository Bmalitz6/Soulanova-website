import React, { useMemo } from 'react';
import { Text, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import type { Course } from '../domain/types';
import { compileCourseIllustration, courseIllustrationSignature } from '../domain/courseIllustration';
import { FairwayArt } from '../../canonical/src/components/GolfGraphics';
const colors={cream:'#F5F2E9',forest:'#153F35'};

export function CourseThumbnail({ course, width = 64, height = 88, holeNumber }: { course: Course; width?: number; height?: number; holeNumber?: number }) {
  const renderWidth = width * 2, renderHeight = Math.max(48, (height - 14) * 2);
  const signature = courseIllustrationSignature(course, renderWidth, renderHeight, holeNumber);
  const model = useMemo(() => signature ? compileCourseIllustration(course, renderWidth, renderHeight, holeNumber) : null, [course, signature, renderWidth, renderHeight, holeNumber]);
  const subject = holeNumber === undefined ? course.name : `${course.name}, hole ${holeNumber}`;
  return <View accessible accessibilityRole="image" accessibilityLabel={model ? `${subject} map thumbnail${model.holeCount ? `, ${model.holeCount} holes represented` : ''}` : `${subject} · generic SoulGolf artwork; map unavailable`} style={{ width, height, borderRadius: 9, overflow: 'hidden', backgroundColor: colors.cream, alignItems: 'center', justifyContent: 'center' }}>
    {model ? <><SvgXml xml={model.svg} width="100%" height={height - 14} preserveAspectRatio="xMidYMid meet"/><Text numberOfLines={1} style={{ width: '100%', height: 14, textAlign: 'center', color: colors.forest, fontSize: 6, backgroundColor: '#F5F2E9' }}>{model.attribution}</Text></> : <View pointerEvents="none" style={{ width: '100%', justifyContent: 'center' }}><FairwayArt compact/><Text style={{ textAlign: 'center', color: colors.forest, fontSize: 7, backgroundColor: '#ECEDE0' }}>MAP UNAVAILABLE</Text></View>}
  </View>;
}
