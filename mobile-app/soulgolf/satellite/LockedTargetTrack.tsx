import React from 'react';
import { View, type GestureResponderEvent } from 'react-native';
import type { MapPoint } from './model';

type Pixel = { x: number; y: number };
type Props = {
  width: number;
  height: number;
  axis: { tee: Pixel; green: Pixel };
  tee: MapPoint;
  green: MapPoint;
  target: MapPoint;
  onTarget: (point: MapPoint) => void;
};

const rad = Math.PI / 180;
const mercator = (point: MapPoint) => ({
  x: point.longitude * rad,
  y: Math.log(Math.tan(Math.PI / 4 + point.latitude * rad / 2)),
});

export function LockedTargetTrack({ axis, tee, green, target, width, height, onTarget }: Props) {
  const dx = axis.green.x - axis.tee.x;
  const dy = axis.green.y - axis.tee.y;
  const start = mercator(tee);
  const end = mercator(green);
  const gx = end.x - start.x;
  const gy = end.y - start.y;
  const span = gx * gx + gy * gy;
  if (span === 0) return null;
  // Calibrate the fixed, flat Mercator camera from its two known endpoint projections.
  const a = (gx * dx - gy * dy) / span;
  const b = (gy * dx + gx * dy) / span;
  const scale = a * a + b * b;
  if (!Number.isFinite(scale) || scale === 0) return null;
  const projected = mercator(target);
  const tx = projected.x - start.x;
  const ty = projected.y - start.y;
  const x = axis.tee.x + a * tx + b * ty;
  const y = axis.tee.y + b * tx - a * ty;
  const choose = (px: number, py: number) => {
    if (!Number.isFinite(px) || !Number.isFinite(py)) return;
    const u = Math.max(0, Math.min(width, px)) - axis.tee.x;
    const v = Math.max(0, Math.min(height, py)) - axis.tee.y;
    const longitude = (start.x + (a * u + b * v) / scale) / rad;
    const northing = start.y + (b * u - a * v) / scale;
    const latitude = (2 * Math.atan(Math.exp(northing)) - Math.PI / 2) / rad;
    if (Math.abs(latitude) <= 85 && Math.abs(longitude) <= 180) onTarget({ latitude, longitude });
  };
  const updateFromTouch = ({ nativeEvent: { locationX, locationY } }: GestureResponderEvent) => {
    choose(locationX, locationY);
  };
  return <View accessible accessibilityRole="adjustable" accessibilityLabel="Shot target"
    accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
    onAccessibilityAction={event => choose(x, y + (event.nativeEvent.actionName === 'increment' ? -12 : 12))}
    onStartShouldSetResponder={() => true}
    onResponderTerminationRequest={() => false}
    onResponderGrant={updateFromTouch}
    onResponderMove={updateFromTouch}
    style={{position:'absolute',top:0,bottom:0,left:0,right:0}}>
    <View pointerEvents="none" style={{position:'absolute',left:x-11,
      top:y-11,width:22,height:22,borderRadius:11,borderWidth:2,
      borderColor:'#C5A568',backgroundColor:'#F8F5ED',alignItems:'center',justifyContent:'center'}}>
      <View style={{width:4,height:4,borderRadius:2,backgroundColor:'#123D32'}}/>
    </View>
  </View>;
}
