import React, { useMemo } from 'react';
import { View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import type { Course } from '../domain/types';
import { compileCourseIllustration, courseIllustrationSignature } from '../domain/courseIllustration';
import { GolfIcon } from '../../canonical/src/components/GolfGraphics';
const colors={cream:'#F5F2E9',forest:'#153F35'};

export function CourseThumbnail({ course, width = 64, height = 88, holeNumber }: { course: Course; width?: number; height?: number; holeNumber?: number }) {
  const renderWidth = width * 2, renderHeight = height * 2;
  const signature = courseIllustrationSignature(course, renderWidth, renderHeight, holeNumber);
  const model = useMemo(() => signature ? compileCourseIllustration(course, renderWidth, renderHeight, holeNumber) : null, [course, signature, renderWidth, renderHeight, holeNumber]);
  const subject = holeNumber === undefined ? course.name : `${course.name}, hole ${holeNumber}`;
  return <View accessible accessibilityRole="image" accessibilityLabel={model ? `${subject} map thumbnail${model.holeCount ? `, ${model.holeCount} holes represented` : ''}; attribution: ${model.attribution}` : `${subject} · generic SoulGolf artwork; map unavailable`} style={{ width, height, borderRadius: 9, overflow: 'hidden', backgroundColor: colors.cream, alignItems: 'center', justifyContent: 'center' }}>
    {model ? <SvgXml xml={model.svg} width="100%" height="100%" preserveAspectRatio="xMidYMid meet"/> : <GolfIcon kind="flag" size={Math.min(width,height)*.45}/>}
  </View>;
}
