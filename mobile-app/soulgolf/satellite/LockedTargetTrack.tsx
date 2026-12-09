import React from 'react';
import { View, type GestureResponderEvent } from 'react-native';
import type { MapPoint } from './model';

type Pixel = { x: number; y: number };
type Props = {
  axis: { tee: Pixel; green: Pixel };
  tee: MapPoint;
  green: MapPoint;
  target: MapPoint;
  onTarget: (point: MapPoint) => void;
};

export function LockedTargetTrack({ axis, tee, green, target, onTarget }: Props) {
  const dx = axis.green.x - axis.tee.x;
  const dy = axis.green.y - axis.tee.y;
  const length = dx * dx + dy * dy;
  const lat = green.latitude - tee.latitude;
  const lon = green.longitude - tee.longitude;
  const fraction = Math.abs(lat) > Math.abs(lon)
    ? (target.latitude - tee.latitude) / lat
    : (target.longitude - tee.longitude) / lon;
  const choose = (value: number) => {
    const t = Math.min(.93, Math.max(.07, value));
    onTarget({ latitude: tee.latitude + lat * t, longitude: tee.longitude + lon * t });
  };
  if (length < 1 || !Number.isFinite(fraction)) return null;
  const updateFromTouch = ({ nativeEvent: { locationX, locationY } }: GestureResponderEvent) => {
    if (!Number.isFinite(locationX) || !Number.isFinite(locationY)) return;
    choose(((locationX - axis.tee.x) * dx + (locationY - axis.tee.y) * dy) / length);
  };
  return <View accessible accessibilityRole="adjustable" accessibilityLabel="Shot target"
    accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
    onAccessibilityAction={event => choose(fraction + (event.nativeEvent.actionName === 'increment' ? .05 : -.05))}
    onStartShouldSetResponder={() => true}
    onResponderTerminationRequest={() => false}
    onResponderGrant={updateFromTouch}
    onResponderMove={updateFromTouch}
    style={{position:'absolute',top:0,bottom:0,left:0,right:0}}>
    <View pointerEvents="none" style={{position:'absolute',left:axis.tee.x+dx*fraction-11,
      top:axis.tee.y+dy*fraction-11,width:22,height:22,borderRadius:11,borderWidth:2,
      borderColor:'#C5A568',backgroundColor:'#F8F5ED',alignItems:'center',justifyContent:'center'}}>
      <View style={{width:4,height:4,borderRadius:2,backgroundColor:'#123D32'}}/>
    </View>
  </View>;
}
