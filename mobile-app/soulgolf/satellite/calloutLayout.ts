export type ScreenPoint={x:number;y:number};
export type Box={x:number;y:number;width:number;height:number};
const overlap=(a:Box,b:Box)=>Math.max(0,Math.min(a.x+a.width,b.x+b.width)-Math.max(a.x,b.x))*Math.max(0,Math.min(a.y+a.height,b.y+b.height)-Math.max(a.y,b.y));
// Pixel-only annotation layout. Leaders identify existing target points; these boxes never become geographic targets.
export function placeCallouts(items:readonly {key:string;point:ScreenPoint;width:number;height:number}[],width:number,height:number){
 const placed:Box[]=[],safeBottom=height-54,controls:Box={x:0,y:0,width:68,height:190};
 return items.slice(0,12).flatMap(item=>{const {point:p}=item,w=item.width,h=item.height;if(![p.x,p.y,w,h,width,height].every(Number.isFinite)||w<20||h<10||p.x<0||p.x>width||p.y<0||p.y>height||height<140)return[];
  const clamp=(box:Box)=>({...box,x:Math.max(8,Math.min(width-w-8,box.x)),y:Math.max(8,Math.min(safeBottom-h,box.y))});
  const candidates=[{x:p.x+16,y:p.y-h/2},{x:p.x-w-16,y:p.y-h/2},{x:width-w-8,y:8},{x:width-w-8,y:safeBottom-h},{x:8,y:safeBottom-h},...placed.flatMap(b=>[{x:p.x+16,y:b.y+b.height+8},{x:p.x-w-16,y:b.y-h-8}])].map(v=>clamp({...v,width:w,height:h}));
  candidates.sort((a,b)=>score(a)-score(b));function score(b:Box){return(overlap(b,controls)+placed.reduce((v,a)=>v+overlap(b,a),0))*1000+Math.hypot(p.x-Math.max(b.x,Math.min(b.x+w,p.x)),p.y-Math.max(b.y,Math.min(b.y+h,p.y)));}
  const box=candidates[0];if(box.x+box.width>width-2||box.y+box.height>safeBottom+1)return[];placed.push(box);return[{key:item.key,point:p,box,leader:{x:Math.max(box.x,Math.min(box.x+w,p.x)),y:Math.max(box.y,Math.min(box.y+h,p.y))}}];
 });
}

// Preserve React state identity for repeated empty/identical native projection callbacks.
export function stableCallouts<T>(previous:readonly T[],next:readonly T[]):readonly T[]{return previous.length===next.length&&JSON.stringify(previous)===JSON.stringify(next)?previous:next;}
