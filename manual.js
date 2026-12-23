// Pair the background and hand-cut subject without passing either through segmentation.
(()=>{
'use strict';
const $=id=>document.getElementById(id),dialog=$('pair'),preview=$('pairCanvas');
const {min,max,round,abs}=Math;
const clamp=(x,a,b)=>max(a,min(b,x));
const canvas=(w,h)=>Object.assign(document.createElement('canvas'),{width:max(1,round(w)),height:max(1,round(h))});
const ctx=c=>c.getContext('2d',{willReadFrequently:true});
const clean=s=>s.replace(/\.[^.]*$/,'');
const views=[...document.querySelectorAll('[data-preview]')];
let state=null,host;
function message(text,error=false){
 $('pairStatus').textContent=text;$('pairStatus').classList.toggle('error',error)
}
function thumbnail(id,c){
 const out=$(id),g=ctx(out);g.clearRect(0,0,out.width,out.height);
 if(!c)return;
 const k=min(out.width/c.width,out.height/c.height);
 g.imageSmoothingQuality='high';g.drawImage(c,(out.width-c.width*k)/2,(out.height-c.height*k)/2,c.width*k,c.height*k)
}
function draw(){
 if(!state)return;
 const {photo,layer,rect,mode,maskOnly}=state;
 const k=min(1,1450/max(photo.width,photo.height)),w=max(1,round(k*photo.width)),h=max(1,round(k*photo.height));
 if(preview.width!==w||preview.height!==h){preview.width=w;preview.height=h}
 const g=ctx(preview);g.clearRect(0,0,w,h);g.imageSmoothingQuality='high';
 if(!layer||!rect){g.drawImage(photo,0,0,w,h);return}
 const pos=[rect.x*w/photo.width,rect.y*h/photo.height,rect.w*w/photo.width,rect.h*h/photo.height];
 g.save();g.drawImage(layer,...pos);
 if(mode==='cutout'){
  if(maskOnly){g.globalCompositeOperation='source-in';g.drawImage(photo,0,0,w,h)}
 }else{
  g.globalCompositeOperation='source-in';g.fillStyle=mode==='red'?'rgba(255,28,75,.50)':host.color();g.fillRect(0,0,w,h);
  g.globalCompositeOperation='destination-over';g.drawImage(photo,0,0,w,h)
 }
 g.restore()
}
function update(){
 const {name,photo,layer,layerName,rect,maskOnly,waiting}=state,ready=!!(layer&&rect);
 $('originalName').textContent=name+' · '+photo.width+' × '+photo.height;
 $('layerName').textContent=layer?layerName+' · '+(maskOnly?'黑白蒙版':'透明主体'):'透明 PNG、WebP 或黑白蒙版';
 $('pairApply').disabled=!ready||!!waiting;
 $('paintFromScratch').disabled=!!waiting;
 $('pairTransform').hidden=!ready;$('inverseRow').hidden=!maskOnly;
 $('inverseMask').checked=!!state.invert;
 preview.classList.toggle('ready',ready);
 thumbnail('originalPreview',photo);thumbnail('layerPreview',layer);
 for(const b of views){b.disabled=!ready;b.setAttribute('aria-pressed',String(b.dataset.preview===state.mode))}
 if(ready){
  const r=$('pairScale');r.value=state.scale;
  r.style.setProperty('--v',((r.value-r.min)/(r.max-r.min)*100)+'%');r.nextElementSibling.textContent=r.value+'%'
 }
 draw()
}
function place(rect){
 state.rect={x:rect.x,y:rect.y,w:rect.w,h:rect.h};
 state.base={...state.rect};state.scale=100;state.drag=null;update()
}
function align(){
 const {photo,layer,maskOnly}=state;if(!layer){update();return}
 const w=photo.width,h=photo.height;
 let fit;
 if(maskOnly)fit={x:0,y:0,w,h,confident:true};
 else if(window.alignCutout)try{fit=window.alignCutout(photo,layer)}catch{}
 if(!fit||![fit.x,fit.y,fit.w,fit.h].every(Number.isFinite)||fit.w<=0||fit.h<=0){
  const k=min(1,w/layer.width,h/layer.height);
  fit={x:(w-layer.width*k)/2,y:(h-layer.height*k)/2,w:layer.width*k,h:layer.height*k}
 }
 place(fit);
 message(maskOnly?'白色区域将作为主体，可反转蒙版。':fit.confident?'已匹配到原图。红色表示保留区域，请检查轮廓。':'未能精确匹配，请拖动红色选区并调整大小。')
}
function decodeLayer(image){
 const g=ctx(image),im=g.getImageData(0,0,image.width,image.height),a=im.data;
 let empty=0,visible=0,gray=0,white=0,black=0;
 const n=a.length/4;
 for(let i=0;i<a.length;i+=4){
  if(a[i+3]<245)empty++;
  if(a[i+3]>0)visible++;
  if(abs(a[i]-a[i+1])+abs(a[i]-a[i+2])<12)gray++;
  if(a[i]<22)black++;else if(a[i]>233)white++
 }
 if(!visible)throw Error('这张图片完全透明，请换一张带有主体的抠图。');
 if(empty)return false;
 if(gray<n*.985||white+black<n*.62||!white||!black)throw Error('这张图没有透明背景。请使用透明底 PNG、WebP 或黑白蒙版。');
 for(let i=0;i<a.length;i+=4){a[i+3]=a[i];a[i]=a[i+1]=a[i+2]=255}
 g.putImageData(im,0,0);return true
}
async function read(which,file){
 if(!file||!state)return;
 const s=state,stamp=++s[which+'Id'];s.waiting++;update();message('正在读取文件…');
 const url=URL.createObjectURL(file);
 try{
  const image=new Image();image.src=url;await image.decode();
  if(state!==s||s[which+'Id']!==stamp)return;
  const c=host.sized(image,3000);
  if(which==='original'){
   s.photo=c;s.name=clean(file.name);
   if(s.fromPrevious){s.layer=null;s.rect=null;s.maskOnly=false;s.fromPrevious=false}
  }else{
   const mask=decodeLayer(c);
   s.layer=c;s.maskOnly=mask;s.invert=false;s.layerName=file.name;s.fromPrevious=false
  }
  s.mode='red';
  if(s.layer){message('正在匹配主体位置…');align()}
  else message('下一步上传已抠好的透明主体，或直接在原图上手绘选区。')
 }catch(e){
  if(state===s&&s[which+'Id']===stamp){
   if(which==='layer'){s.layer=null;s.rect=null;s.maskOnly=false;s.fromPrevious=false}
   message(e.name==='Error'?e.message:'无法读取图片，请换用 JPG、PNG 或 WebP。',true)
  }
 }finally{
  URL.revokeObjectURL(url);s.waiting--;if(state===s)update()
 }
}
function open(){
 const src=host.current();if(!src)return;
 const m=src.manual;
 state={photo:src.photo,name:src.name,layer:null,mode:'red',maskOnly:false,originalId:0,layerId:0,waiting:0};
 if(m){
  Object.assign(state,{layer:m.layer,layerName:m.layerName,maskOnly:m.maskOnly,invert:m.invert,rect:{...m.rect},base:{...m.rect},scale:100,fromPrevious:true})
 }
 dialog.showModal();dialog.querySelector('.pairControls').scrollTop=0;
 message(m?'正在使用上次的对齐位置。':'已载入当前原图。可先换一张原图，再上传与它对应的已抠主体。');
 update()
}
function move(x,y){
 const {rect:r,photo:p}=state;
 r.x=clamp(x,-r.w+1,p.width-1);r.y=clamp(y,-r.h+1,p.height-1);draw()
}
function scale(n){
 const {rect:r,base:b}=state,s=clamp(round(n*2)/2,5,400);
 const x=r.x+r.w/2,y=r.y+r.h/2;
 r.w=b.w*s/100;r.h=b.h*s/100;state.scale=s;
 move(x-r.w/2,y-r.h/2);update()
}
function apply(){
 const {photo,name,layer,layerName,maskOnly,invert,rect}=state;
 const current=host.current();
 if(photo===current.photo&&layer===current.manual?.layer&&['x','y','w','h'].every(k=>rect[k]===current.manual.rect[k])){
   dialog.close();return
 }
 const w=photo.width,h=photo.height,plate=canvas(w,h),g=ctx(plate);
 g.imageSmoothingQuality='high';g.drawImage(layer,rect.x,rect.y,rect.w,rect.h);
 const im=g.getImageData(0,0,w,h),p=im.data,raw=new Uint8ClampedArray(w*h);
 let nonempty=false;
 // Use the supplied RGB, preserving its soft edge exactly once in the matte.
 for(let i=0,n=0;i<p.length;i+=4,n++){
  raw[n]=p[i+3];if(raw[n]){if(raw[n]>5)nonempty=true;p[i+3]=255}
 }
 if(!nonempty){message('没有可见主体，请检查图层位置和透明度。',true);return}
 if(!maskOnly){
  g.putImageData(im,0,0);
  g.globalCompositeOperation='destination-over';g.drawImage(photo,0,0);g.globalCompositeOperation='source-over'
 }
 dialog.close();
 host.commit({name,photo,raw,mw:w,mh:h,manual:{layer,layerName,rect:{...rect},maskOnly,invert},foreground:maskOnly?null:plate})
}
function connect(){
 $('manualBtn').onclick=open;
 $('autoAgain').onclick=()=>host.auto();
 dialog.onclose=()=>{state=null;preview.width=preview.height=1};
 for(const [key,btnId,fileId] of [['original','pickOriginal','pairOriginal'],['layer','pickLayer','pairLayer']]){
  const btn=$(btnId),f=$(fileId);btn.onclick=()=>f.click();
  f.onchange=()=>{read(key,f.files[0]);f.value=''};
  btn.ondragover=e=>{e.preventDefault();btn.classList.add('dragging')};
  btn.ondragleave=()=>btn.classList.remove('dragging');
  btn.ondrop=e=>{e.preventDefault();e.stopPropagation();btn.classList.remove('dragging');read(key,e.dataTransfer.files[0])}
 }
 dialog.addEventListener('paste',e=>{
  const f=e.clipboardData?.files?.[0];if(f){e.preventDefault();read(e.target.closest('[data-which]')?.dataset.which||'layer',f)}
 });
 for(const b of views)b.onclick=()=>{state.mode=b.dataset.preview;update()};
 $('pairRecenter').onclick=align;
 $('pairFit').onclick=()=>place({x:0,y:0,w:state.photo.width,h:state.photo.height});
 $('pairNative').onclick=()=>{
  const {photo,layer}=state;place({x:(photo.width-layer.width)/2,y:(photo.height-layer.height)/2,w:layer.width,h:layer.height})
 };
 $('inverseMask').onchange=()=>{
  const m=state.layer,c=canvas(m.width,m.height),g=ctx(c);
  g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.globalCompositeOperation='destination-out';g.drawImage(m,0,0);
  state.layer=c;state.invert=!state.invert;update()
 };
 $('pairScale').oninput=e=>scale(+e.target.value);
 preview.onpointerdown=e=>{
  if(!state.rect||e.button!==0||!e.isPrimary)return;
  const q=preview.getBoundingClientRect();
  state.drag={x:e.clientX,y:e.clientY,a:state.rect.x,b:state.rect.y,sx:state.photo.width/q.width,sy:state.photo.height/q.height};
  preview.setPointerCapture(e.pointerId);preview.focus({preventScroll:true})
 };
 preview.onpointermove=e=>{
  const d=state?.drag;if(!d||!preview.hasPointerCapture(e.pointerId))return;
  move(d.a+(e.clientX-d.x)*d.sx,d.b+(e.clientY-d.y)*d.sy)
 };
 preview.onpointerup=preview.onpointercancel=preview.onlostpointercapture=()=>{if(state)state.drag=null};
 preview.onwheel=e=>{if(!state.rect)return;e.preventDefault();scale(state.scale*Math.exp(-e.deltaY*.0015))};
 preview.onkeydown=e=>{
  if(!state.rect)return;
  const d={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
  if(!d)return;e.preventDefault();const step=e.shiftKey?10:1;
  move(state.rect.x+step*d[0],state.rect.y+step*d[1])
 };
 $('pairApply').onclick=apply;
 $('paintFromScratch').onclick=()=>{
  const {photo,name}=state;dialog.close();host.handDraw({photo,name})
 }
}
window.setupManual=api=>{host=api;connect()}
})();
