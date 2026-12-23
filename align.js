// Register a transparent, optionally trimmed and resized layer against its source.
// Coordinates below refer to pixel edges. Only opaque foreground colors are matched.
(() => {
 'use strict';
 const {max,min,abs,round,floor}=Math;
 function preview(image,limit){
   const scale=min(1,limit/max(image.width,image.height));
   const w=max(1,round(scale*image.width)),h=max(1,round(scale*image.height));
   let c=image;
   if(scale<1){c=document.createElement('canvas');c.width=w;c.height=h}
   const g=c.getContext('2d',{willReadFrequently:true});
   if(c!==image){
     g.imageSmoothingQuality='high';g.drawImage(image,0,0,w,h)
   }
   return {w,h,rx:w/image.width,ry:h/image.height,data:g.getImageData(0,0,w,h).data}
 }
 function samples(layer){
   const {w,h,data,rx,ry}=preview(layer,320);
   const valid=[];
   let l=w,t=h,r=0,b=0;
   for(let y=0,i=0;y<h;y++)for(let x=0;x<w;x++,i+=4){
     if(data[i+3]<210)continue;
     l=min(l,x);r=max(r,x+1);t=min(t,y);b=max(b,y+1);
     valid.push(i)
   }
   if(valid.length<24)return null;
   const cx=(l+r)/(2*rx),cy=(t+b)/(2*ry),diam=max((r-l)/rx,(b-t)/ry);
   const pts=[];let red=0,green=0,blue=0;
   // Low-discrepancy ordering keeps even the short coarse pass spatially distributed.
   for(let j=0;j<min(480,valid.length);j++){
     const i=valid[floor(((.27183+j*.61803398875)%1)*valid.length)];
     const x=((i/4)%w+.5)/rx-cx,y=(floor(i/4/w)+.5)/ry-cy;
     pts.push({x,y,r:data[i],g:data[i+1],b:data[i+2]});
     red+=data[i];green+=data[i+1];blue+=data[i+2]
   }
   const n=pts.length;
   let dev=0;
   for(const p of pts)dev+=abs(p.r-red/n)+abs(p.g-green/n)+abs(p.b-blue/n);
   return {pts,cx,cy,diam,dev:dev/(3*n)}
 }
 // At a reduced image size, reuse the same sample offsets for every translation.
 function locate(f,pts,s){
   const {w,h,rx,ry,data}=f,n=min(42,pts.length);
   const offsets=new Int32Array(n);
   let left=0,right=w-1,top=0,bottom=h-1;
   for(let i=0;i<n;i++){
     const x=round(pts[i].x*s*rx),y=round(pts[i].y*s*ry);
     offsets[i]=4*(x+y*w);
     left=max(left,-x);right=min(right,w-1-x);top=max(top,-y);bottom=min(bottom,h-1-y)
   }
   let best=Infinity,bx=0,by=0;
   for(let y=top;y<=bottom;y++)for(let x=left;x<=right;x++){
     const start=4*(x+y*w);let sum=0;
     for(let i=0;i<n&&sum<best;i++){
       const k=start+offsets[i],p=pts[i];
       sum+=min(225,abs(data[k]-p.r)+abs(data[k+1]-p.g)+abs(data[k+2]-p.b))
     }
     if(sum<best){best=sum;bx=x;by=y}
   }
   return {x:(bx+.5)/rx,y:(by+.5)/ry,s,err:best/(3*n)}
 }
 function score(f,pts,x,y,s,n,limit=Infinity){
   let sum=0;
   const {data,w,h,rx,ry}=f;
   for(let i=0;i<n;i++){
     const p=pts[i],u=floor((x+p.x*s)*rx),v=floor((y+p.y*s)*ry);
     if(u<0||v<0||u>=w||v>=h)sum+=360;
     else{
       const j=4*(u+v*w);
       sum+=min(225,abs(data[j]-p.r)+abs(data[j+1]-p.g)+abs(data[j+2]-p.b))
     }
     if(sum>=limit*3*n)return Infinity
   }
   return sum/(3*n)
 }
 function refine(f,pts,c,step,ds,radius,n){
   let best={...c,err:score(f,pts,c.x,c.y,c.s,n)};
   for(let k=-radius;k<=radius;k++){
     const s=c.s+k*ds;if(s<=0)continue;
     for(let i=-3;i<=3;i++)for(let j=-3;j<=3;j++){
       const x=c.x+i*step,y=c.y+j*step;
       const err=score(f,pts,x,y,s,n,best.err);
       if(err<best.err)best={x,y,s,err}
     }
   }
   return best
 }
 // Small native-resolution crops may lose all their texture on the coarse grid.
 // A unique match at widely separated, fully opaque pixels is unambiguous.
 function exactCrop(photo,layer,patch){
   const W=photo.width,H=photo.height,w=layer.width,h=layer.height;
   if(w>W||h>H||max(w,h)>640||patch.dev<.85)return null;
   const rgba=preview(layer,640).data,keys=[];
   for(const p of patch.pts){
     const x=floor(p.x+patch.cx),y=floor(p.y+patch.cy),j=4*(y*w+x);
     if(rgba[j+3]===255)keys.push({offset:4*(y*W+x),r:rgba[j],g:rgba[j+1],b:rgba[j+2]});
     if(keys.length>=36)break
   }
   if(keys.length<12)return null;
   const data=photo.getContext('2d').getImageData(0,0,W,H).data;
   let match=null,checks=0;
   for(let y=0;y<=H-h;y++)for(let x=0;x<=W-w;x++){
     const base=4*(y*W+x);
     let j=0;
     for(;j<keys.length;j++){
       const k=keys[j],i=base+k.offset;
       if(data[i]!==k.r||data[i+1]!==k.g||data[i+2]!==k.b)break;
       if(++checks>1200000)return null
     }
     if(j!==keys.length)continue;
     if(match)return null;
     match={x,y,w,h,confident:true}
   }
   return match
 }
 window.alignCutout=function(photo,layer){
   const W=photo.width,H=photo.height,w=layer.width,h=layer.height;
   if(!(W&&H&&w&&h))throw new Error('图片尺寸无效');
   const same=abs(W*h-H*w)<=max(W,H,w,h);
   const full={x:0,y:0,w:W,h:H,confident:true};
   const fit=min(1,W/w,H/h),fallback=same?{...full,confident:false}:{x:(W-w*fit)/2,y:(H-h*fit)/2,w:w*fit,h:h*fit,confident:false};
   if(W===w&&H===h)return full;
   const patch=samples(layer);
   if(!patch||min(W,H)<8)return fallback;
   const {pts,cx,cy,diam,dev}=patch,D=max(W,H);
   if(same){
     const f=preview(photo,320),s=W/w;
     if(score(f,pts,cx*s,cy*s,s,pts.length)<min(16,max(2,dev*.55)))return full
   }
   if(diam<.24*D||dev<10){
     const exact=exactCrop(photo,layer,patch);
     if(exact)return exact
   }
   if(dev<3)return fallback;
   const first=preview(photo,136),unit=D/max(first.w,first.h);
   const scales=[fit];
   for(let s=max(W/w,H/h,fit);s*diam>=7*unit&&scales.length<65;s/=1.078){
     if(s*diam<=D*1.015&&abs(s-fit)>.007)scales.push(s)
   }
   const byError=(a,b)=>a.err-b.err;
   const found=scales.map(s=>locate(first,pts,s)).filter(c=>Number.isFinite(c.err)).sort(byError);
   if(!found.length)return fallback;
   const native=found.find(c=>c.s===fit);
   let shortlist=found.slice(0,12);
   if(native&&!shortlist.includes(native))shortlist.push(native);
   // Re-evaluate at successively finer scales; no full-resolution sliding window.
   let frame=first;
   for(let edge=272;;edge*=2){
     if(max(frame.w,frame.h)<D)frame=preview(photo,edge);
     const step=D/max(frame.w,frame.h),start=edge===272;
     const n=min(pts.length,start?84:176);
     shortlist=shortlist.map(c=>refine(frame,pts,c,step,(start?2.5:1.55)*step/diam,start?5:3,n)).sort(byError).slice(0,start?6:3);
     if(edge>=D)break
   }
   let best=shortlist.map(c=>refine(frame,pts,c,.45,.68/diam,3,pts.length)).sort(byError)[0];
   // Prefer exact pixel registration for crops that were not resized.
   if(abs(best.s-1)*diam<=4){
     const x=round(best.x-cx),y=round(best.y-cy);
     for(let i=-2;i<=2;i++)for(let j=-2;j<=2;j++){
       const err=score(frame,pts,x+i+cx,y+j+cy,1,pts.length);
       if(err<best.err+(.35*(best.s!==1)))best={x:x+i+cx,y:y+j+cy,s:1,err}
     }
   }
   if(best.err>min(22,max(3.5,dev*.55))||best.s*diam<5||best.s<=0)return fallback;
   const x=best.x-cx*best.s,y=best.y-cy*best.s;
   return {x,y,w:w*best.s,h:h*best.s,confident:true}
 }
})();
