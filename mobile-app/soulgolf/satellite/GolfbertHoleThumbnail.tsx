import React from 'react';
import { ActivityIndicator, View } from 'react-native';
import { RefinedFlag } from '../canonical/src/components/GolfGraphics';
import { distanceMeters } from '../canonical/src/domain/golf';
import { golfbertFramingStart, type readGolfbertPreviewHole } from './golfbertPreview';
import { orientedHoleViewport } from './holeViewport';
import { PremiumHoleThumbnailArtwork } from './PremiumCourseThumbnail';
import { HoleShotTrack, normalizeHoleTrack } from './HoleShotTrack';
import { golfPremium as premium } from './premiumTheme';

export type MappedHolePreview = Awaited<ReturnType<typeof readGolfbertPreviewHole>>;

const previewWidth = 62;
const previewHeight = 80;
export function GolfbertHoleThumbnail({data, hole, loading, publishedYards, width = previewWidth, height = previewHeight, showShotTrack = false, fallback}: {
  data?: Pick<MappedHolePreview, 'tee' | 'green' | 'polygons'> & {teeName?:string} | null; hole: number; loading: boolean; publishedYards?: number; width?: number; height?: number; showShotTrack?:boolean;
  fallback?:React.ReactNode;
}) {
  const playingPoints = data?.polygons.filter(polygon=>!polygon.key.startsWith('Water')).flatMap(polygon => polygon.points) ?? [];
  const start = data && golfbertFramingStart(data,publishedYards??0,!!data.teeName);
  const anchors = data ? [start ?? playingPoints.reduce((far,point)=>
    distanceMeters(point,data.green)>distanceMeters(far,data.green)?point:far,data.green),data.green] : [];
  const viewport = start || playingPoints.length ? orientedHoleViewport(anchors, width, height,
    'vertical', {top: 8, right: 7, bottom: 8, left: 7}, playingPoints) : null;
  if (data && viewport) {
    const shapes = data.polygons.map(polygon => ({
      key: polygon.key,
      kind: polygon.key.startsWith('Green') ? 'green' : polygon.key.startsWith('Sand') ? 'bunker' : polygon.key.startsWith('Water') ? 'water_hazard' : 'fairway',
      d: polygon.points.map((point, index) => {
        const {x, y} = viewport.project(point);
        return (index ? 'L' : 'M') + x.toFixed(2) + ',' + y.toFixed(2);
      }).join(' ') + ' Z',
    }));
    const artwork=<PremiumHoleThumbnailArtwork width={width} height={height} shapes={shapes}
      viewport={shapes.length ? undefined : viewport}
      accessibilityLabel={`Hole ${hole} map thumbnail · Golfbert`}/>;
    if(!showShotTrack)return artwork;
    return <View style={{width,height}}>
      {artwork}
      <HoleShotTrack key={hole} points={normalizeHoleTrack(viewport.path,width,height)}
        width={width} height={height} yards={distanceMeters(anchors[0],anchors[1])/.9144} approximate/>
    </View>;
  }
  if(fallback)return <>{fallback}</>;
  return <View style={{width, height, borderRadius: 11,
    borderWidth: 1.5, borderColor: premium.goldBorder, backgroundColor: premium.ivory,
    alignItems: 'center', justifyContent: 'center'}}>
    {loading
      ? <ActivityIndicator color={premium.forest} accessibilityLabel={`Loading Hole ${hole} preview`}/>
      : <View accessibilityLabel={data===undefined?`Open Hole ${hole} to view its map`:`Hole ${hole} preview unavailable`}>
          <RefinedFlag color={premium.goldText}/>
        </View>}
  </View>;
}
