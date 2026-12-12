import React from 'react';
import { View } from 'react-native';
import type { HoleMapData } from '../domain/holeGeometry';
import { canRenderPremiumHoleThumbnail } from '../domain/holeArtwork';
import { permittedCourseGeometrySource } from '../domain/courseIllustration';
import type { Course } from '../domain/types';
import { GolfIcon } from '../../canonical/src/components/GolfGraphics';
import {IllustratedHoleThumbnail} from './IllustrationGraphic';
const colors={cream:'#F5F2E9',forest:'#153F35'};

export function HoleThumbnail({ course, holeNumber, mapping, visible = true, width = 54, height = 70 }: { course: Course; holeNumber: number; mapping?: HoleMapData; visible?: boolean; width?: number; height?: number }) {
  // A numbered playing line alone is not an illustrated hole. Require exact,
  // associated fairway, green and tee surfaces; nearby context is not ownership.
  const data = visible && mapping && mapping.courseId === course.id && mapping.hole === holeNumber && !mapping.demo && permittedCourseGeometrySource(mapping.source) && canRenderPremiumHoleThumbnail(mapping) ? mapping : null;
  const subject = `${course.name}, hole ${holeNumber}`;
  return <View accessible accessibilityRole="image" accessibilityLabel={data ? `${subject} map thumbnail · ${data.attribution}` : `${subject} · SoulGolf course emblem; hole geometry unavailable`} style={{ width, height, borderRadius: 5, overflow: 'hidden', backgroundColor: colors.cream, alignItems: 'center', justifyContent: 'center' }}>
    {data ? <IllustratedHoleThumbnail data={data}/> : <GolfIcon kind="flag" size={Math.min(width,height)*.48}/>}
  </View>;
}
