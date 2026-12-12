// Screen-space transforms only; source map coordinates/yardage math are unchanged.
export type ImageFit = {left:number;top:number;width:number;height:number};
export function displayedMap(fit:ImageFit,zoom:number,pan:{x:number;y:number}) {
  return {left:fit.left+fit.width/2+pan.x-fit.width*zoom/2,top:fit.top+fit.height/2+pan.y-fit.height*zoom/2,width:fit.width*zoom,height:fit.height*zoom};
}
export function unzoomMapTap(point:{x:number;y:number},fit:ImageFit,zoom:number,pan:{x:number;y:number}) {
  if(!Number.isFinite(zoom)||zoom<1||zoom>4||![point.x,point.y,pan.x,pan.y].every(Number.isFinite))return null;
  const display=displayedMap(fit,zoom,pan);
  return {x:(point.x-display.left)/zoom+fit.left,y:(point.y-display.top)/zoom+fit.top};
}
