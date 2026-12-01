import React, { useMemo } from 'react';
import { Text, View } from 'react-native';
import type { HoleMapData } from '../domain/holeGeometry';
import { individualHoleReady } from '../domain/holeFraming';
import { permittedCourseGeometrySource } from '../domain/courseIllustration';
import { compileHoleIllustration, illustrationSignature, validIllustration, type HoleIllustration } from '../domain/holeIllustration';
import { SvgXml } from 'react-native-svg';
import type { Course } from '../domain/types';
import { FairwayArt } from '../../canonical/src/components/GolfGraphics';
const colors={cream:'#F5F2E9',forest:'#153F35'};

const thumbnailCache = new Map<string, HoleIllustration>();
function cachedThumbnail(data: HoleMapData, width: number, height: number, signature: string): HoleIllustration | null {
  const existing = thumbnailCache.get(signature);
  if (existing && validIllustration(existing, signature)) return existing;
  const result = compileHoleIllustration(data, width, height);
  if (!result || result.signature !== signature) return null;
  thumbnailCache.set(signature, result);
  while (thumbnailCache.size > 96) thumbnailCache.delete(thumbnailCache.keys().next().value!);
  return result;
}

export function HoleThumbnail({ course, holeNumber, mapping, visible = true, width = 54, height = 70 }: { course: Course; holeNumber: number; mapping?: HoleMapData; visible?: boolean; width?: number; height?: number }) {
  const data = visible && mapping && mapping.courseId === course.id && mapping.hole === holeNumber && !mapping.demo && permittedCourseGeometrySource(mapping.source) && individualHoleReady(mapping) ? mapping : null;
  const renderWidth = width * 2, renderHeight = height * 2;
  const signature = data ? illustrationSignature(data, renderWidth, renderHeight) : null;
  const model = useMemo(() => data && signature ? cachedThumbnail(data, renderWidth, renderHeight, signature) : null, [data, signature, renderWidth, renderHeight]);
  const subject = `${course.name}, hole ${holeNumber}`;
  return <View accessible accessibilityRole="image" accessibilityLabel={model ? `${subject} map thumbnail · ${data?.attribution}` : `${subject} · generic SoulGolf artwork; map unavailable`} style={{ width, height, borderRadius: 5, overflow: 'hidden', backgroundColor: colors.cream, alignItems: 'center', justifyContent: 'center' }}>
    {model ? <><SvgXml xml={model.svg} width="100%" height={height - 10} preserveAspectRatio="xMidYMid meet" pointerEvents="none"/><Text numberOfLines={1} style={{ width: '100%', height: 10, textAlign: 'center', color: colors.forest, fontSize: 5, backgroundColor: '#F5F2E9' }}>{data?.attribution}</Text></> : <View pointerEvents="none" style={{ flex: 1, width: '100%', justifyContent: 'center' }}><FairwayArt compact/><Text numberOfLines={2} style={{ textAlign: 'center', color: colors.forest, fontSize: 6, backgroundColor: '#ECEDE0' }}>HOLE {holeNumber} · MAP UNAVAILABLE</Text></View>}
  </View>;
}
