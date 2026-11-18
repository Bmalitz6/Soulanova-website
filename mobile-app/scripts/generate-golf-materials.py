"""Original seamless surface materials. No photographs, course shapes or provider data."""
from pathlib import Path
import math,random,zlib,struct,json,hashlib
out=Path(__file__).resolve().parents[1]/'assets/golfMaterials';out.mkdir(exist_ok=True)
def png(w,h,pixels):
 def chunk(k,d):return struct.pack('!I',len(d))+k+d+struct.pack('!I',zlib.crc32(k+d)&0xffffffff)
 rows=b''.join(b'\0'+pixels[y*w*3:(y+1)*w*3] for y in range(h))
 return b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('!2I5B',w,h,8,2,0,0,0))+chunk(b'IDAT',zlib.compress(rows,9))+chunk(b'IEND',b'')
materials={'surround':(71,87,49),'fairway':(112,139,77),'green':(116,155,87),'sand':(214,207,181),'water':(53,91,94)}
receipt=[]
for seed,(name,base) in enumerate(materials.items(),901):
 rng=random.Random(seed);grid=[[rng.uniform(-1,1) for _ in range(16)] for _ in range(16)];pixels=bytearray()
 for y in range(256):
  for x in range(256):
   gx,gy=x/16,y/16;ix,iy=int(gx),int(gy);u=gx-ix;v=gy-iy;u=u*u*(3-2*u);v=v*v*(3-2*v)
   coarse=(grid[iy%16][ix%16]*(1-u)+grid[iy%16][(ix+1)%16]*u)*(1-v)+(grid[(iy+1)%16][ix%16]*(1-u)+grid[(iy+1)%16][(ix+1)%16]*u)*v
   grain=rng.gauss(0,2.4 if name!='sand' else 5)
   blade=math.sin(x*2.2+y*.61)*1.8+math.sin(x*.91-y*2.4)*1.1
   tone=coarse*8+grain+(blade if name not in ('water','sand') else 0)
   if name=='fairway':tone+=math.sin((x+y)*math.pi/64)*4
   if name=='green':tone+=math.sin((x+y)*math.pi/32)*2.5
   if name=='water':tone=coarse*5+grain*.45+math.sin(y*.65+math.sin(x*.09))*1.8
   for channel,b in enumerate(base):pixels.append(max(0,min(255,round(b+tone*(1.1 if channel==1 and name!='sand' else 1)))))
 data=png(256,256,bytes(pixels));path=out/(name+'.png');path.write_bytes(data);receipt.append({'file':path.name,'sha256':hashlib.sha256(data).hexdigest(),'size':len(data)})
(out/'PROVENANCE.json').write_text(json.dumps({'source':'Original procedural materials authored in generate-golf-materials.py','containsCourseData':False,'containsPhotographs':False,'providerRequests':0,'description':'Decorative seamless surface grains; not imagery, terrain elevations, course features or real grass locations. Applied only within approved fictional areas; live area gates unchanged.','files':receipt},indent=2)+'\n')
print('Created five original decorative material textures.')
