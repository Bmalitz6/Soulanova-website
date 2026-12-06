import type { Course, Feature, Geometry } from './types.ts';
import type { Camera } from './mapProjection.ts';
import { fitCamera, project } from './mapProjection.ts';
import { geometryPoints, validMapFeature } from './holeGeometry.ts';
import { premiumIllustrationPaint } from './holeIllustration.ts';

export const COURSE_ILLUSTRATION_VERSION = 'course-map-2';
export type CourseIllustration = { key: string; courseId: string; holeNumber?: number; signature: string; camera: Camera; svg: string; attribution: string; holeCount: number };
const cache = new Map<string, CourseIllustration>();
const digest = (value: string) => { let n = 2166136261; for (let i = 0; i < value.length; i++) { n ^= value.charCodeAt(i); n = Math.imul(n, 16777619); } return (n >>> 0).toString(16).padStart(8, '0'); };
export const permittedCourseGeometrySource = (source: string) => /openstreetmap|opengolfapi|fairwaymapper/i.test(source);
function pathFor(geometry: Geometry, camera: Camera): string {
  if (geometry.type === 'Point') return '';
  const rings = geometry.type === 'Polygon' ? geometry.coordinates : [geometry.coordinates];
  return rings.map(ring => ring.map((point, i) => { const p = project(camera, { longitude: point[0], latitude: point[1] }); return `${i ? 'L' : 'M'}${p.x.toFixed(2)},${p.y.toFixed(2)}`; }).join(' ') + (geometry.type === 'Polygon' ? ' Z' : '')).join(' ');
}
function courseFeatures(course: Course, holeNumber?: number): Feature[] {
  const holes = holeNumber === undefined ? course.holes : course.holes.filter(hole => hole.number === holeNumber);
  const rows = holes.flatMap(hole => hole.features
    .filter(feature => (feature.properties.hole === undefined || feature.properties.hole === hole.number) && permittedCourseGeometrySource(feature.properties.source) && validMapFeature(feature))
    .map(feature => ({ ...feature, properties: { ...feature.properties, hole: feature.properties.hole ?? hole.number } })));
  const unique = new Map<string, Feature>();
  for (const feature of rows) unique.set(JSON.stringify([feature.properties.hole, feature.properties.source, feature.properties.license, feature.properties.kind, feature.properties.sourceId ?? '', feature.geometry]), feature);
  return [...unique.values()];
}

/** Stable geometry/source signature used both for cache keys and UI invalidation. */
export function courseIllustrationSignature(course: Course, width = 160, height = 96, holeNumber?: number): string | null {
  if (course.demo || (holeNumber !== undefined && (!Number.isInteger(holeNumber) || holeNumber < 1 || holeNumber > 36)) || !Number.isFinite(width) || !Number.isFinite(height) || width < 40 || height < 40) return null;
  const features = courseFeatures(course, holeNumber);
  if (!features.length || features.length > 1200) return null;
  return JSON.stringify([COURSE_ILLUSTRATION_VERSION, course.id, holeNumber ?? null, width, height, features.map(f => [f.properties.hole, f.properties.source, f.properties.license, f.properties.kind, f.properties.sourceId ?? '', f.geometry]).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))]);
}

export function compileCourseIllustration(course: Course, width = 160, height = 96, holeNumber?: number): CourseIllustration | null {
  const signature = courseIllustrationSignature(course, width, height, holeNumber);
  if (!signature) return null;
  const features = courseFeatures(course, holeNumber);
  const key = `${course.id}:${holeNumber ?? 'course'}:${digest(signature)}`;
  const cached = cache.get(key);
  if (cached?.signature === signature) return cached;
  const points = features.flatMap(f => geometryPoints(f.geometry));
  if (!points.length || points.length > 20000) return null;
  const camera = fitCamera(points, width, height, 8);
  if (!camera) return null;
  const elements = features.map(feature => {
    const kind = feature.properties.kind, style = premiumIllustrationPaint(kind), geometry = feature.geometry;
    if (geometry.type === 'Point') { const point = project(camera, { longitude: geometry.coordinates[0], latitude: geometry.coordinates[1] }); return `<circle cx="${point.x.toFixed(2)}" cy="${point.y.toFixed(2)}" r="2.2" fill="${style.fill}" stroke="${style.stroke}" stroke-width=".8"/>`; }
    const d = pathFor(geometry, camera);
    return `<path d="${d}" fill="${geometry.type === 'LineString' ? 'none' : style.fill}" stroke="${geometry.type === 'LineString' ? '#C2A46A' : style.stroke}" stroke-width="${geometry.type === 'LineString' ? '1.4' : '.8'}"${geometry.type === 'LineString' ? ' stroke-dasharray="3 2"' : ''} stroke-linecap="round" stroke-linejoin="round" fill-rule="evenodd"/>`;
  }).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#F5F2E9"/>${elements}</svg>`;
  const attribution = [...new Set(features.map(f => `${f.properties.source} · ${f.properties.license}`))].join(' / ');
  const model = { key, courseId: course.id, ...(holeNumber === undefined ? {} : { holeNumber }), signature, camera, svg, attribution, holeCount: new Set(features.map(f => f.properties.hole).filter((n): n is number => Number.isInteger(n))).size };
  cache.set(key, model); while (cache.size > 48) cache.delete(cache.keys().next().value!);
  return model;
}

/** Render an attributed whole-course geometry response without assigning unnumbered features to Hole 1. */
export function compileFairwayMapperCourseOverview(courseId:string,rows:readonly Feature[],width=160,height=96,sourceSHA256=''):CourseIllustration|null{
  if(!courseId||!/^([a-f0-9]{64})$/.test(sourceSHA256)||!Number.isFinite(width)||!Number.isFinite(height)||width<40||height<40||!Array.isArray(rows)||rows.length<1||rows.length>80)return null;
  const features:Feature[]=[];
  for(const row of rows){
    if(!row||row.type!=='Feature'||row.properties?.source!=='FairwayMapper / OpenStreetMap'||row.properties.license!=='ODbL-1.0'||
      (row.properties.hole!==undefined&&(!Number.isInteger(row.properties.hole)||row.properties.hole<1||row.properties.hole>36))||!validMapFeature(row as Parameters<typeof validMapFeature>[0]))return null;
    features.push(row);
  }
  const signature=JSON.stringify(['fairwaymapper-course-overview-v2',courseId,sourceSHA256,width,height,features.map(f=>[f.properties.hole??null,f.properties.sourceId??'',f.properties.kind,f.geometry]).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)))]);
  const key=`${courseId}:overview:${digest(signature)}`,cached=cache.get(key);if(cached?.signature===signature)return cached;
  const points=features.flatMap(f=>geometryPoints(f.geometry));if(!points.length||points.length>MAX_OVERVIEW_POINTS)return null;
  const camera=fitCamera(points,width,height,8);if(!camera)return null;
  const elements=features.map(feature=>{
    const geometry=feature.geometry,style=premiumIllustrationPaint(feature.properties.kind);
    if(geometry.type==='Point'){const point=project(camera,{longitude:geometry.coordinates[0],latitude:geometry.coordinates[1]});return `<circle cx="${point.x.toFixed(2)}" cy="${point.y.toFixed(2)}" r="2.2" fill="${style.fill}" stroke="${style.stroke}" stroke-width=".8"/>`;}
    const d=pathFor(geometry,camera);
    return `<path d="${d}" fill="${geometry.type==='LineString'?'none':style.fill}" stroke="${geometry.type==='LineString'?'#C2A46A':style.stroke}" stroke-width="${geometry.type==='LineString'?'1.4':'.8'}"${geometry.type==='LineString'?' stroke-dasharray="3 2"':''} stroke-linecap="round" stroke-linejoin="round" fill-rule="evenodd"/>`;
  }).join('');
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#F5F2E9"/>${elements}</svg>`;
  const attribution='© OpenStreetMap contributors · ODbL-1.0';
  const model:CourseIllustration={key,courseId,signature,camera,svg,attribution,holeCount:new Set(features.map(f=>f.properties.hole).filter((n):n is number=>Number.isInteger(n))).size};
  cache.set(key,model);while(cache.size>48)cache.delete(cache.keys().next().value!);return model;
}
const MAX_OVERVIEW_POINTS=6000;
export function courseIllustrationCacheStats() { return { entries: cache.size }; }
