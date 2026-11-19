export type ScreenPoint={x:number;y:number};
export type Box={x:number;y:number;width:number;height:number};
const overlap=(a:Box,b:Box)=>Math.max(0,Math.min(a.x+a.width,b.x+b.width)-Math.max(a.x,b.x))*Math.max(0,Math.min(a.y+a.height,b.y+b.height)-Math.max(a.y,b.y));
// Pixel placement only. Never move target coordinates or accept overlapping cards as a fallback.
export function placeCallouts(items:readonly {key:string;point:ScreenPoint;width:number;height:number}[],width:number,height:number){
 const placed:Box[]=[],safeBottom=height-54,controls:Box[]=[{x:0,y:0,width:70,height:230},{x:width-126,y:0,width:126,height:70}];
 return items.slice(0,12).flatMap(item=>{const {point:p}=item,w=item.width,h=item.height;if(![p.x,p.y,w,h,width,height].every(Number.isFinite)||w<20||h<10||p.x<0||p.x>width||p.y<0||p.y>height||height<140)return[];
  const clamp=(box:Box)=>({...box,x:Math.max(8,Math.min(width-w-8,box.x)),y:Math.max(8,Math.min(safeBottom-h,box.y))});
  const candidates=[{x:p.x+14,y:p.y-h/2},{x:p.x-w-14,y:p.y-h/2},...Array.from({length:Math.max(1,Math.ceil(height/12))},(_,i)=>[{x:width-w-8,y:8+i*12},{x:8,y:8+i*12}]).flat()].map(v=>clamp({...v,width:w,height:h}));
  const usable=candidates.filter(b=>b.x+b.width<=width-2&&b.y+b.height<=safeBottom&&![...controls,...placed].some(other=>overlap(b,other)>0));
  const score=(b:Box)=>Math.hypot(p.x-Math.max(b.x,Math.min(b.x+w,p.x)),p.y-Math.max(b.y,Math.min(b.y+h,p.y)));
  usable.sort((a,b)=>score(a)-score(b));const box=usable[0];if(!box)return[];placed.push(box);return[{key:item.key,point:p,box,leader:{x:Math.max(box.x,Math.min(box.x+w,p.x)),y:Math.max(box.y,Math.min(box.y+h,p.y))}}];
 });
}
export function stableCallouts<T>(previous:readonly T[],next:readonly T[]):readonly T[]{return previous.length===next.length&&JSON.stringify(previous)===JSON.stringify(next)?previous:next;}
