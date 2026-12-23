(()=>{
'use strict';
const $=id=>document.getElementById(id),all=q=>[...document.querySelectorAll(q)];
const clamp=(v,a,b)=>Math.max(a,Math.min(v,b)),{round,min,max,ceil,abs,hypot}=Math;
const canvas=(w,h)=>{const c=document.createElement('canvas');c.width=max(1,round(w));c.height=max(1,round(h));return c};
const paint=(c,read=false)=>c.getContext('2d',read?{willReadFrequently:true}:undefined);
const flag=(el,v)=>el.setAttribute('aria-pressed',String(Boolean(v)));
const pause=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
const swatches=['#ff82f5','#fcff70','#24b274','#1b75c6','#bfffa5','#ff613e','#ffffff','#151619'];
const captions=[
 ['A Quiet Orbit\nSpacewalk','STS-41-B\nFebruary 1984'],
 ['Passing Through\nA Study in Motion','Field Notes\nLight and Shadow'],
 ['Figures in Space\nAn Open Interval','Selected Studies\nForm and Colour'],
 ['Somewhere Still\nBetween Two Frames','Visual Archive\nA Moment in Time'],
 ['浮游时刻\n光影习作','形与色\n日常观察']
];
const defaults=()=>({color:swatches[0],layout:'rows',swap:false,ratio:'3:4',effect:'photo',film:false,filmAmount:75,filmGrain:50,scale:100,crop:100,dot:12,tx:0,ty:0,px:0,py:0,
 text:'sides',caption1:captions[1][0],caption2:captions[1][1],auto:true,ink:'#151515',bold:false,size:16});
let cfg=defaults(),undo=[],redo=[],token=0,locked=false,view='poster',raf=0,seq=0,source=null,cut=null,gesture=null,zoom=1,panX=0,panY=0;
let toastTimer,edit=null,choice=1,space=false,activeGroup='';
const art=$('art'),paper=$('paper'),vp=$('viewport'),samples=window.silhouetteSamples;
function say(str){clearTimeout(toastTimer);$('toast').textContent=str;$('toast').hidden=false;toastTimer=setTimeout(()=>$('toast').hidden=true,3200)}
function range(el,v,unit=''){
 el.value=v;el.style.setProperty('--v',((+el.value-el.min)/(el.max-el.min)*100)+'%');
 el.nextElementSibling.textContent=el.value+unit;
}
function syncHistory(){$('undoBtn').disabled=!undo.length;$('redoBtn').disabled=!redo.length}
function change(patch,group='',quick=false){
 if(!source||!Object.keys(patch).some(k=>cfg[k]!==patch[k]))return;
 if(!group||group!==activeGroup){undo.push(cfg);if(undo.length>60)undo.shift()}
 activeGroup=group;redo=[];cfg={...cfg,...patch};
 if(quick){syncHistory();requestPaint()}else sync()
}
function travel(back){
 const a=back?undo:redo,b=back?redo:undo;if(!a.length||locked)return;
 activeGroup='';b.push(cfg);cfg=a.pop();switchView('poster');sync()
}
function switchView(next){
 if(view!==next){view=next;resetZoom()}
 art.classList.toggle('source',view==='source');
 all('[data-key=view] button').forEach(b=>flag(b,b.dataset.val===view));
 requestPaint()
}
function luminance(hex){
 let a=hex.slice(1).match(/../g).map(s=>parseInt(s,16)/255);
 return a[0]*.299+a[1]*.587+a[2]*.114
}
const contrast=bg=>luminance(bg)>.566?'#141415':'#ffffff';
function sync(){
 syncHistory();
 for(const el of all('[data-key] button')){
  const key=el.parentElement.dataset.key;flag(el,el.dataset.val===(key==='view'?view:cfg[key]))
 }
 $('ratio').value=cfg.ratio;$('swapBtn').querySelector('svg').classList.toggle('rot',cfg.layout==='cols');
 $('swapBtn').title=cfg.layout==='one'?(cfg.swap?'切换为主体':'切换为剪影'):'对调主体和剪影';
 const simple=cfg.layout==='one';
 $('scale').parentElement.hidden=simple&&cfg.swap;$('crop').parentElement.hidden=simple&&!cfg.swap;
 $('dotsRow').hidden=cfg.effect==='photo'||(simple&&cfg.swap);
 document.querySelector('[data-key=effect]').hidden=simple&&cfg.swap;
 $('effectsTitle').textContent=simple&&cfg.swap?'剪影场景':'主体效果';
 document.querySelector('[data-val=seam]').textContent=simple?'底部':'分界线';
 for(const id of ['scale','crop','dot','size'])range($(id),cfg[id],['scale','crop'].includes(id)?'%':'');
 $('colorChip').style.background=$('color').value=$('customColor').value=cfg.color;
 if(document.activeElement!==$('hexText'))$('hexText').value=cfg.color.toUpperCase();
 for(const b of all('#swatches button'))flag(b,b.dataset.color===cfg.color);
 $('captionBox').hidden=cfg.text==='none';$('shuffle').hidden=cfg.text==='none';
 for(const k of ['caption1','caption2'])if($(k).value!==cfg[k])$(k).value=cfg[k];
 let labels=cfg.text==='sides'?['左侧文字','右侧文字']:['第一行文字','第二行文字'];
 labels.forEach((v,i)=>{$('caption'+(i+1)).placeholder=v;$('caption'+(i+1)).setAttribute('aria-label',v)});
 $('inkChip').style.background=$('ink').value=cfg.auto?contrast(cfg.color):cfg.ink;
 flag($('film'),cfg.film);$('film').setAttribute('aria-expanded',String(cfg.film));$('filmSettings').hidden=!cfg.film;
 for(const id of ['filmAmount','filmGrain'])range($(id),cfg[id],'%');
 flag($('auto'),cfg.auto);flag($('bold'),cfg.bold);
 requestPaint()
}
// Style previews render each recipe with the current photo, selection and captions.
const styles=[
 ['街头圆点',1,62,'dots','seam'],
 ['绿野分行',2,78,'photo','seam'],
 ['深蓝留白',3,77,'photo','sides'],
 ['粉色漫游',0,100,'photo','sides'],
 ['浅绿小景',4,68,'photo','sides'],
 ['白底悬浮',6,102,'photo','sides'],
 ['白底贴边',6,130,'photo','sides'],
 ['黑底方块',7,90,'squares','seam']
];
function openStyles(){
 if(!source)return;
 const prev=cfg,grid=$('styleList');
 grid.replaceChildren();
 try{
  for(const [i,[label,index,scale,effect,text]] of styles.entries()){
   const preset={layout:'rows',swap:false,ratio:'3:4',color:swatches[index],scale,effect,text,auto:true,size:16,bold:false,
    crop:100,tx:0,ty:i===6?.5-.608*scale/200:0,px:0,py:0,dot:effect==='dots'?10:12};
   cfg={...prev,...preset};
   const c=canvas(360,480),button=document.createElement('button'),span=document.createElement('span');
   draw(c);span.textContent='0'+(i+1)+'　'+label;
   button.append(c,span);
   button.onclick=()=>{$('styles').close();switchView('poster');resetZoom();change(preset)};
   grid.appendChild(button)
  }
 }finally{cfg=prev}
 $('styles').showModal()
}
$('openStyles').onclick=openStyles;


function addControls(){
 const names=['粉色','亮黄','翡翠绿','湖蓝','浅绿','橘红','白色','黑色'];
 swatches.forEach((color,i)=>{
  const b=document.createElement('button');b.dataset.color=color;b.style.backgroundColor=color;
  b.title=names[i]+' '+color.toUpperCase();b.setAttribute('aria-label',names[i]);b.onclick=()=>{switchView('poster');change({color})};
  $('swatches').append(b)
 });
 $('swatches').insertAdjacentHTML('beforeend','<label title="自定义颜色"><input id="customColor" type="color" aria-label="自定义颜色"></label>');
 for(const b of all('[data-key] button'))b.onclick=()=>{
  const k=b.parentElement.dataset.key,v=b.dataset.val;
  if(k==='view')return switchView(v);
  switchView('poster');
  if(k==='layout'){resetZoom();change({layout:v,swap:v==='one'?false:cfg.swap})}
  else change({[k]:v})
 };
 for(const id of ['scale','crop','dot','size','filmAmount','filmGrain','color','customColor','ink','caption1','caption2']){
  const el=$(id);el.oninput=()=>{
   switchView('poster');
   let key=id==='customColor'?'color':id;
   const patch={[key]:el.type==='range'?+el.value:el.value};
   if(key==='ink')patch.auto=false;
   change(patch,key)
  };
  el.onblur=el.onchange=()=>activeGroup='';
  if(el.type==='range')el.ondblclick=()=>change({[id]:defaults()[id]})
 }
 $('hexText').onfocus=e=>e.target.select();
 $('hexText').onchange=e=>{
   let v=e.target.value.trim().replace(/^#/,'');if(v.length===3)v=[...v].map(x=>x+x).join('');
   if(/^[a-f\d]{6}$/i.test(v)){switchView('poster');change({color:'#'+v.toLowerCase()})}else say('请输入有效的色值，例如 #FF82F5');
   e.target.value=cfg.color.toUpperCase()
 };
 $('hexText').onkeydown=e=>{if(e.key==='Enter')e.target.blur()};
 $('ratio').onchange=e=>{switchView('poster');resetZoom();change({ratio:e.target.value})};
 $('swapBtn').onclick=()=>{switchView('poster');change({swap:!cfg.swap})};
 $('center').onclick=()=>{switchView('poster');resetZoom();change({tx:0,ty:0,px:0,py:0,crop:100,scale:100})};
 $('undoBtn').onclick=()=>travel(true);$('redoBtn').onclick=()=>travel(false);
 $('resetBtn').onclick=()=>{if(!source)return;switchView('poster');resetZoom();change({...source.initial});say('已复原排版、滤镜与选区，可撤销')};
 for(const key of ['auto','bold','film'])$(key).onclick=()=>{switchView('poster');change({[key]:!cfg[key],...(key==='auto'&&cfg.auto?{ink:contrast(cfg.color)}:{})})};
 $('shuffle').onclick=()=>{switchView('poster');choice=(choice+1)%captions.length;change({caption1:captions[choice][0],caption2:captions[choice][1]})};
}
function fromUrl(src){return new Promise((resolve,reject)=>{
 const im=new Image();im.onload=()=>resolve(im);im.onerror=()=>reject(new Error('图片无法读取，请换用 JPG、PNG 或 WebP'));im.src=src
})}
function sized(image,limit){
 const w=image.naturalWidth||image.width,h=image.naturalHeight||image.height,s=min(1,limit/max(w,h)),c=canvas(w*s,h*s),g=paint(c,true);
 g.imageSmoothingQuality='high';g.drawImage(image,0,0,c.width,c.height);return c
}
function getAlpha(photo){
 const tiny=sized(photo,192),d=paint(tiny).getImageData(0,0,tiny.width,tiny.height).data;
 let empty=0,solid=0;for(let i=3;i<d.length;i+=4){if(d[i]<62)empty++;if(d[i]>145)solid++}
 if(empty<d.length*.003||!solid)return null;
 const raw=sized(photo,2100),g=paint(raw),img=g.getImageData(0,0,raw.width,raw.height),p=img.data;
 for(let i=3;i<p.length;i+=4){p[i-3]=p[i-2]=p[i-1]=p[i];p[i]=255}
 g.putImageData(img,0,0);return raw
}
function thumbDraw(photo){
 const c=$('thumb'),g=paint(c),s=max(c.width/photo.width,c.height/photo.height);
 g.fillStyle='#eceef2';g.fillRect(0,0,c.width,c.height);g.imageSmoothingQuality='high';
 g.drawImage(photo,(c.width-photo.width*s)/2,(c.height-photo.height*s)/2,photo.width*s,photo.height*s)
}
function loading(on,msg){
 locked=on;$('loading').hidden=!on;if(msg)$('progress').textContent=msg;
 if(on&&document.activeElement instanceof HTMLElement)document.activeElement.blur()
}
function present(data,sample=null,selection=null){
 const same=source?.photo===data.photo;
 const initial={...defaults(),selection:selection||{threshold:sample?.id==='ski'?69:sample?.id==='moon'?63:50,soft:0,lines:[]}};
 if(sample)Object.assign(initial,{caption1:sample.line1,caption2:sample.line2,color:sample.color});
 const keep=!sample&&cut?{...cfg,selection:initial.selection}:initial;
 if(!same&&!sample&&cut){
   Object.assign(keep,{scale:100,crop:100,tx:0,ty:0,px:0,py:0});
   if(samples.some(s=>cfg.caption1===s.line1&&cfg.caption2===s.line2)){
    keep.caption1=initial.caption1;keep.caption2=initial.caption2
   }
 }
 source={...data,initial,plate:same?source.plate:null};
 cfg=keep;undo=[];redo=[];activeGroup='';cut=null;gesture=null;thumbDraw(data.photo);
 $('manualInfo').textContent=data.manual?'调整对齐':data.hand?'手绘选区':'原图 + 已抠主体';
 $('autoAgain').hidden=!(data.manual||data.hand);
 switchView('poster');resetZoom();sync();prepare()
}
async function load(file,sample=null,reuse=null){
 const id=++token;
 let url,failed='';
 loading(true,sample?'正在准备示例…':'正在读取照片…');
 try{
  if(file&&(!file.type.startsWith('image/')&&!/\.(png|jpe?g|webp|avif|bmp|gif)$/i.test(file.name)))throw new Error('请导入图片文件');
  const photo=reuse?reuse.photo:sized(await fromUrl(sample?sample.src:(url=URL.createObjectURL(file))),3000);
  if(id!==token)return;
  let mask=sample?.mask?sized(await fromUrl(sample.mask),1600):getAlpha(photo);
  const transparent=!sample&&!!mask;
  if(!mask){
   try{
    const status=t=>{if(id===token)$('progress').textContent=t};
    mask=window.enhanceMatte?await window.enhanceMatte(photo,status):window.refineMatte(photo,await SilhouetteEngine.segment(photo,status))
   }catch(err){
    failed=err.message||'自动提取失败';
    mask=sized(photo,1500);const g=paint(mask);g.fillStyle='black';g.fillRect(0,0,mask.width,mask.height)
   }
  }
  if(id!==token)return;
  const rgba=paint(mask).getImageData(0,0,mask.width,mask.height).data,raw=new Uint8ClampedArray(mask.width*mask.height);
  for(let j=0;j<raw.length;j++)raw[j]=rgba[j*4];
  if(reuse&&(failed||!raw.some(v=>v>128))){loading(false);say('未识别到清晰主体，已保留你的手动抠图');return}
  const name=reuse?.name||sample?.name||file.name.replace(/\.[^.]*$/,'');
  present({photo,raw,mw:mask.width,mh:mask.height,name,transparent},sample);
  loading(false);
  if(!failed&&!sample&&cut.box.empty)failed='没有检测到明显的前景';
  if(failed){openEdit();$('editTitle').textContent='请手动涂选主体';$('editTitle').title=failed}
  else if(!sample)say(transparent?'已使用图片的透明通道':'主体已提取，可用「修整选区」微调')
 }catch(e){if(id===token){loading(false);say(e.message||'导入失败')}}
 finally{if(url)URL.revokeObjectURL(url)}
}
window.setupManual({
 current:()=>source,color:()=>cfg.color,sized,
 auto:()=>load(null,null,source),
 commit:data=>{present(data);say('已根据手动抠图生成海报，可继续修整选区')},
 handDraw:({photo,name})=>{
   const scale=min(1,1800/max(photo.width,photo.height));
   const mw=max(1,round(photo.width*scale)),mh=max(1,round(photo.height*scale));
   openEdit({photo,name,mw,mh,raw:new Uint8ClampedArray(mw*mh),hand:true})
 }
});
function connectInput(){
 $('pick').onclick=()=>$('file').click();
 $('file').onchange=e=>{const f=e.target.files[0];if(f)load(f);e.target.value=''};
 $('cancelLoad').onclick=()=>{token++;loading(false)};
 window.addEventListener('paste',e=>{
   if(document.querySelector('dialog[open]'))return;
   const f=Array.from(e.clipboardData?.files||[]).find(a=>a.type.startsWith('image/'));
   if(f){e.preventDefault();load(f)}
 });
 window.addEventListener('dragover',e=>{if(e.dataTransfer.types.includes('Files')){e.preventDefault();if(!document.querySelector('dialog[open]'))$('drop').hidden=false}});
 window.addEventListener('dragleave',e=>{if(!e.relatedTarget)$('drop').hidden=true});
 window.addEventListener('drop',e=>{e.preventDefault();$('drop').hidden=true;const f=e.dataTransfer.files[0];if(f&&!document.querySelector('dialog[open]'))load(f)});
 $('example').onclick=()=>$('examples').showModal();
 samples.forEach(s=>{
   const button=document.createElement('button'),im=document.createElement('img'),sw=document.createElement('span');
   im.src=s.src;im.alt='';sw.style.background=s.color;button.append(im,s.name,sw);
   button.onclick=()=>{$('examples').close();load(null,s)};$('sampleList').appendChild(button)
 });
}

function stroke(g,line,part=false){
 const {pts,mode,r}=line;
 if(!pts.length)return;
 g.save();g.fillStyle=g.strokeStyle='#fff';g.globalCompositeOperation=mode==='add'?'source-over':'destination-out';
 g.lineCap=g.lineJoin='round';g.lineWidth=r*2;
 const start=part?max(0,pts.length-4):0;
 g.beginPath();
 if(pts.length===2){g.arc(pts[0],pts[1],r,0,Math.PI*2);g.fill()}
 else{g.moveTo(pts[start],pts[start+1]);for(let i=start+2;i<pts.length;i+=2)g.lineTo(pts[i],pts[i+1]);g.stroke()}
 g.restore()
}
function makeMask(selection){
 const {mw:w,mh:h,raw,transparent,manual}=selection.draft||source;
 const c=canvas(w,h),g=paint(c,true),im=g.createImageData(w,h),v=im.data;
 const lut=new Uint8ClampedArray(256);
 for(let i=0;i<256;i++){
  const pivot=(100-selection.threshold)*.01;
  let a=clamp((i/255-pivot)/.27+.5,0,1);
  if(transparent||manual){
    // Preserve a hand-cut soft edge at the midpoint and move coverage continuously.
    const t=selection.threshold/100;
    lut[i]=selection.threshold===50?i:255*i*t/(i*t+(255-i)*(1-t))
  }else lut[i]=i===0?0:i===255?255:255*a*a*(3-2*a)
 }
 v.fill(255);
 for(let i=0;i<v.length;i+=4)v[i+3]=lut[raw[i>>2]];
 g.putImageData(im,0,0);
 for(const line of selection.lines)stroke(g,line);
 return c
}
function feather(c,n){
 if(!n)return c;
 const m=canvas(c.width,c.height),g=paint(m,true);
 g.filter='blur('+(n*max(c.width,c.height)/1550)+'px)';g.drawImage(c,0,0);g.filter='none';return m
}
function bounds(c){
 let w=c.width,h=c.height,left=w,right=-1,top=h,bottom=-1;
 const a=paint(c).getImageData(0,0,w,h).data,level=source?.manual?5:119;
 for(let y=0,i=3;y<h;y++)for(let x=0;x<w;x++,i+=4)if(a[i]>level){
   if(x<left)left=x;if(x>right)right=x;if(y<top)top=y;if(y>bottom)bottom=y;
 }
 return bottom<0?{x:0,y:0,w:1,h:1,empty:true}:{x:left/w,y:top/h,w:(right-left+1)/w,h:(bottom-top+1)/h}
}
function applyMask(g,m,w,h){g.globalCompositeOperation='destination-in';g.drawImage(m,0,0,w,h);g.globalCompositeOperation='source-over'}
// The plate stays registered to the original photo, including in separate exports.
// Store changes to RGB and luminance grain once, then mix them as the sliders move.
function makeFilmPlate(photo){
 const {width:w,height:h}=photo;
 const src=paint(photo,true).getImageData(0,0,w,h).data,delta=new Int8Array(src.length);
 const curve=points=>{
   const lut=new Float32Array(256);
   for(let i=0;i<256;i++){
     const x=i*(points.length-1)/255,k=min(points.length-2,Math.floor(x));
     lut[i]=points[k]+(points[k+1]-points[k])*(x-k)
   }
   return lut
 };
 // Lift the toe toward blue-green, warm the midtones and roll off bright whites.
 const red=curve([22,39,72,112,152,185,216,239,254]);
 const green=curve([27,44,69,103,138,168,198,225,245]);
 const blue=curve([31,47,67,94,118,145,174,201,229]);
 const grainWeight=curve([.62,.81,.94,1,1,.96,.87,.74,.48]);
 let seed=0x513a2b97;
 function noise(){
   seed=(Math.imul(seed,1664525)+1013904223)>>>0;
   return ((seed>>>24)+((seed>>>16)&255)+((seed>>>8)&255)-382.5)/128
 }
 // Combine fine and soft grain so it remains visible at normal poster sizes.
 const step=max(1.35,max(w,h)/1050),n=ceil(w/step)+2;
 const row=()=>Float32Array.from({length:n},noise);
 const aLine=new Float32Array(n);
 let a=row(),b=row(),nextRow=step;
 for(let y=0,i=0;y<h;y++){
   if(y>=nextRow){a=b;b=row();nextRow+=step}
   const fy=1-(nextRow-y)/step,yy=((y+.5)*2/h-1)**2;
   for(let k=0;k<n;k++)aLine[k]=a[k]*(1-fy)+b[k]*fy;
   for(let x=0;x<w;x++,i+=4){
     if(src[i+3]===0)continue;
     const r=src[i],g=src[i+1],v=src[i+2],l=(r*54+g*183+v*19)>>>8;
     const radius=yy+((x+.5)*2/w-1)**2,edge=max(0,radius-.28);
     const falloff=1-.067*edge*edge;
     delta[i]=round(red[(r*7+l+4)>>3]*falloff-r);
     delta[i+1]=round(green[(g*7+l+4)>>3]*falloff-g);
     delta[i+2]=round(blue[(v*7+l+4)>>3]*falloff-v);
     const xx=x/step,ix=xx|0,fx=xx-ix;
     const grain=(aLine[ix]*(1-fx)+aLine[ix+1]*fx)*23+noise()*14;
     delta[i+3]=clamp(round(grain*grainWeight[l]),-127,127)
   }
 }
 const image=canvas(w,h),g=paint(image,true);
 return {src,delta,image,g,strip:g.createImageData(w,min(256,h))}
}
function filmPhoto(key,layer=source.photo,slot='plate'){
 if(!key)return layer;
 const plate=source[slot]||(source[slot]=makeFilmPlate(layer));
 if(plate.key===key)return plate.image;
 const {src,delta,image,g,strip}=plate,out=strip.data,mix=cfg.filmAmount/100,grain=mix*cfg.filmGrain/100;
 for(let top=0;top<image.height;top+=strip.height){
   const start=top*image.width*4,end=min(src.length,start+out.length);
   for(let i=start,j=0;i<end;i+=4,j+=4){
     const d=delta[i+3]*grain;
     out[j]=src[i]+mix*delta[i]+d;
     out[j+1]=src[i+1]+mix*delta[i+1]+d;
     out[j+2]=src[i+2]+mix*delta[i+2]+d;
     out[j+3]=src[i+3]
   }
   g.putImageData(strip,0,top)
 }
 plate.key=key;
 return image
}
function prepare(){
 const key=cfg.film&&cfg.filmAmount?cfg.filmAmount+'/'+cfg.filmGrain:'';
 const sameMask=cut&&cut.selection===cfg.selection;
 if(sameMask&&cut.keyFilm===key)return;
 const photo=filmPhoto(key),w=photo.width,h=photo.height;
 const alpha=sameMask?cut.alpha:feather(makeMask(cfg.selection),cfg.selection.soft);
 const c=sameMask?cut.image:canvas(w,h),g=paint(c);
 g.clearRect(0,0,w,h);g.drawImage(source.foreground?filmPhoto(key,source.foreground,'fgPlate'):photo,0,0);
 if(source.transparent){
   const im=g.getImageData(0,0,w,h);
   for(let i=3;i<im.data.length;i+=4)if(im.data[i])im.data[i]=255;
   g.putImageData(im,0,0)
 }
 applyMask(g,alpha,w,h);
 cut={selection:cfg.selection,alpha,image:c,photo,keyFilm:key,box:sameMask?cut.box:bounds(alpha),tint:null,pixels:null};
}
function colored(){
 if(cut.tint&&cut.color===cfg.color)return cut.tint;
 const {alpha}=cut,c=canvas(alpha.width,alpha.height),g=paint(c);
 g.fillStyle=cfg.color;g.fillRect(0,0,c.width,c.height);applyMask(g,alpha,c.width,c.height);
 cut.tint=c;cut.color=cfg.color;return c
}
function shape(){
 const src=source.photo;
 let [a,b]=cfg.ratio==='original'?[src.width,src.height]:cfg.ratio.split(':').map(Number);
 if(cfg.ratio==='original'&&cfg.layout==='rows')b*=2;
 if(cfg.ratio==='original'&&cfg.layout==='cols')a*=2;
 const k=1200/max(a,b);
 return {w:max(2,2*round(a*k/2)),h:max(2,2*round(b*k/2))}
}
function panes(){
 const {w,h}=shape(),rows=cfg.layout==='rows',cols=cfg.layout==='cols';
 const W=cols?w/2:w,H=rows?h/2:h;
 const a={x:0,y:0,w:W,h:H},b={x:cols?W:0,y:rows?H:0,w:W,h:H};
 let top=cfg.swap?b:a,photo=cfg.swap?a:b;
 return {cut:top,scene:photo,showCut:cfg.layout!=='one'||!cfg.swap,showScene:cfg.layout!=='one'||cfg.swap}
}
function transform(p,isCut){
 const {width:w,height:h}=source.photo;
 if(isCut){
  const b=cut.box;
  const s=min(p.w*.79/(w*b.w),p.h*.608/(h*b.h))*cfg.scale/100;
  return {x:p.x+p.w*(.5+cfg.tx)-w*s*(b.x+b.w/2),y:p.y+p.h*(.5+cfg.ty)-h*s*(b.y+b.h/2),w:w*s,h:h*s}
 }
 const s=max(p.w/w,p.h/h)*cfg.crop/100;
 return {x:p.x+clamp((p.w-w*s)/2+cfg.px*p.w,p.w-w*s,0),y:p.y+clamp((p.h-h*s)/2+cfg.py*p.h,p.h-h*s,0),w:w*s,h:h*s}
}
function pixelate(g,p,t){
 const step=cfg.dot*min(p.w/900,p.h/600),cols=ceil(p.w/step),rows=ceil(p.h/step);
 const key=[cols,rows,t.x-p.x,t.y-p.y,t.w,t.h].join(',');
 if(cut.key!==key){
   const c=canvas(cols,rows),q=paint(c,true);q.imageSmoothingQuality='high';
   q.drawImage(cut.image,(t.x-p.x)*cols/p.w,(t.y-p.y)*rows/p.h,t.w*cols/p.w,t.h*rows/p.h);
   cut.key=key;cut.pixels=q.getImageData(0,0,cols,rows).data
 }
 const data=cut.pixels,xstep=p.w/cols,ystep=p.h/rows;
 for(let y=0,i=0;y<rows;y++)for(let x=0;x<cols;x++,i+=4){
  if(data[i+3]<28)continue;
  const r=min(xstep,ystep)*.467*Math.sqrt(data[i+3]/255);
  const cx=p.x+(x+.5)*xstep,cy=p.y+(y+.5)*ystep;
  g.fillStyle='rgb('+data[i]+','+data[i+1]+','+data[i+2]+')';
  if(cfg.effect==='dots'){g.beginPath();g.arc(cx,cy,r,0,Math.PI*2);g.fill()}
  else g.fillRect(cx-r,cy-r,2*r,2*r)
 }
}
function drawPane(g,p,subject){
 const t=transform(p,subject);
 g.save();g.beginPath();g.rect(p.x,p.y,p.w,p.h);g.clip();
 if(subject){
  g.fillStyle=cfg.color;g.fillRect(p.x,p.y,p.w,p.h);
  if(cfg.effect==='photo')g.drawImage(cut.image,t.x,t.y,t.w,t.h);else pixelate(g,p,t)
 }else{
  g.fillStyle='#fff';g.fillRect(p.x,p.y,p.w,p.h);
  g.drawImage(cut.photo,t.x,t.y,t.w,t.h);
  g.drawImage(colored(),t.x,t.y,t.w,t.h)
 }
 g.restore()
}
// Choose readable type on the actual strip of photo under the caption.
function sceneInk(p){
 const vertical=cfg.layout==='cols',single=cfg.layout==='one';
 const span=vertical?p.h:p.w,step=1.25*cfg.size*span/900;
 const edge=vertical?p.w:p.h;
 const line=cfg.text==='sides'?edge*.5:single?edge-2*step:(vertical?p.x:p.y)===0?edge-step:step;
 const key=[p.w,p.h,cfg.color,cfg.px,cfg.py,cfg.crop,vertical,line].join('|');
 if(cut.inkKey===key)return cut.inkValue;
 const c=canvas(80,80),g=paint(c,true);
 g.scale(80/p.w,80/p.h);g.translate(-p.x,-p.y);drawPane(g,p,false);
 const pos=clamp(round(line*80/edge),1,78);
 const d=g.getImageData(...(vertical?[pos-1,4,3,72]:[4,pos-1,72,3])).data;
 let sum=0;for(let i=0;i<d.length;i+=4)sum+=.299*d[i]+.587*d[i+1]+.114*d[i+2];
 cut.inkKey=key;cut.inkValue=sum/(d.length/4)>139?'#141415':'#ffffff';
 return cut.inkValue
}

function lettering(g,part='poster'){
 if(cfg.text==='none')return;
 const {w,h}=shape(),p=panes();
 const front=part==='cut'||(part==='poster'&&p.showCut);
 const under=part==='scene'||(part==='poster'&&p.showScene);
 const font=(size,heavy)=>{g.font=(heavy?'700 ':'500 ')+size+'px Arial, "PingFang SC", sans-serif'};
 const colors=cfg.auto?[contrast(cfg.color),under&&(cfg.text==='seam'||!front)?sceneInk(p.scene):'#ffffff']:[cfg.ink,cfg.ink];
 g.save();g.textAlign='center';g.textBaseline='middle';
 if(cfg.text==='sides'){
  if(!front&&cfg.layout!=='one'){g.restore();return}
  const a=front?p.cut:p.scene,sz=cfg.size*min(a.w/900,a.h/465);
  const blocks=[cfg.caption1,cfg.caption2].map(v=>v.split('\n').slice(0,8));
  font(sz,cfg.bold);
  const widest=max(1,...blocks.flat().map(v=>g.measureText(v).width)),size=min(sz,sz*a.w*.31/widest);
  font(size,cfg.bold);g.fillStyle=colors[front?0:1];
  if(!front){g.shadowColor=colors[1]==='#ffffff'?'#000b':'#fffd';g.shadowBlur=3}
  blocks.forEach((rows,i)=>rows.forEach((v,j)=>g.fillText(v,a.x+a.w*(i?.8:.2),a.y+a.h*.5+(j-(rows.length-1)/2)*size*1.32,a.w*.315)));
 }else{
  const vertical=cfg.layout==='cols',span=vertical?h:w;
  const size=cfg.size*span/900,offset=size*1.25;
  const only=cfg.layout==='one';
  function spread(str,pane,idx){
   const second=idx===1;
   const lineAtEnd=only?true:vertical?pane.x===0:pane.y===0;
   const base=lineAtEnd?(vertical?pane.x+pane.w:pane.y+pane.h):(vertical?pane.x:pane.y);
   const delta=only?-(second?offset:3*offset):lineAtEnd?-offset:offset;
   const y=base+delta;
   let words=str.trim().split(/\s+/).filter(Boolean);if(!words.length)return;
   if(words.length===1&&/[\u3400-\u9fff]/.test(str))words=[...words[0]];
   g.save();
   if(vertical){g.translate(y,h);g.rotate(-Math.PI/2)}else g.translate(0,y);
   g.fillStyle=colors[only?(front?0:1):idx];
   if((only&&under)||(!only&&second)){g.shadowColor=colors[1]==='#ffffff'?'#14141499':'#ffffff92';g.shadowBlur=2.5*hypot(g.getTransform().a,g.getTransform().b)+1}
   font(size,cfg.bold);const len=()=>words.reduce((sum,w)=>sum+g.measureText(w).width,0);
   const sz=min(size,size*span*.906/max(1,len()+(words.length-1)*size*.35));font(sz,cfg.bold);
   const gap=(span*.906-len())/max(1,words.length-1);
   let x=span*.047;g.textAlign='left';
   if(words.length===1)x=(span-len())*.5;
   for(const v of words){g.fillText(v,x,0);x+=g.measureText(v).width+gap}
   g.restore()
  }
  if(only||front)spread(cfg.caption1,only?(front?p.cut:p.scene):p.cut,0);
  if(only||under)spread(cfg.caption2,only?(front?p.cut:p.scene):p.scene,1);
 }
 g.restore()
}
function draw(canvasEl,part='poster'){
 prepare();
 const g=paint(canvasEl),W=canvasEl.width,H=canvasEl.height;
 g.save();g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,W,H);g.imageSmoothingQuality='high';
 if(['subject','shadow','mask','source'].includes(part)){
   if(part==='mask'){
    g.fillStyle='#000';g.fillRect(0,0,W,H);g.drawImage(cut.alpha,0,0,W,H)
   }else g.drawImage(part==='source'?source.photo:part==='subject'?cut.image:colored(),0,0,W,H)
 }else{
   const sz=shape(),ps=panes();
   if(part==='poster'){
    g.scale(W/sz.w,H/sz.h);
    if(ps.showCut)drawPane(g,ps.cut,true);if(ps.showScene)drawPane(g,ps.scene,false)
   }else{
    const p=ps[part];g.scale(W/p.w,H/p.h);g.translate(-p.x,-p.y);drawPane(g,p,part==='cut')
   }
   lettering(g,part);
 }
 g.restore()
}
function requestPaint(){if(!raf)raf=requestAnimationFrame(paintView)}
function displayPart(){return view==='source'||(space&&zoom<=1)?'source':'poster'}
function paintView(){
 raf=0;if(!source)return;
 const part=displayPart(),{w,h}=part==='poster'?shape():{w:source.photo.width,h:source.photo.height};
 const ww=vp.clientWidth,hh=vp.clientHeight;if(!ww||!hh)return;
 const sideSpace=innerWidth<=760&&!document.body.classList.contains('full')?82:0;
 const room=innerWidth>1140&&!document.body.classList.contains('full')&&ww-hh*w/h<294?34:0;
 let k=min((ww-sideSpace)/w,(hh-room)/h)*zoom;
 if(part==='poster'&&cfg.layout==='cols'&&w>h&&zoom===1&&room)k=min(k,(hh-room*2)/h);
 const pw=max(1,round(w*k)),ph=max(1,round(h*k));
 panX=clamp(panX,-max(0,(pw-ww)/2),max(0,(pw-ww)/2));panY=clamp(panY,-max(0,(ph-hh)/2),max(0,(ph-hh)/2));
 paper.style.width=pw+'px';paper.style.height=ph+'px';paper.style.marginLeft=panX+'px';paper.style.marginTop=panY+'px';
 const dpr=min(2.5,max(1.5,devicePixelRatio)),s=min(dpr,3000/max(pw,ph)),cw=round(pw*s),ch=round(ph*s);
 if(art.width!==cw||art.height!==ch){art.width=cw;art.height=ch}
 draw(art,part);
 $('dimensions').textContent=w+' × '+h+' px';
 $('fitBtn').textContent=round(zoom*100)+'%';$('enlarge').disabled=zoom>=4;$('shrink').disabled=zoom<=.4
}
function resetZoom(){zoom=1;panX=panY=0;requestPaint()}
function setZoom(v){zoom=clamp(round(v*100)/100,.4,4);requestPaint()}
function full(on){document.body.classList.toggle('full',on);$('closeFull').hidden=!on;resetZoom()}
function initCanvas(){
 new ResizeObserver(requestPaint).observe(vp);
 $('fitBtn').onclick=resetZoom;$('enlarge').onclick=()=>setZoom(zoom*1.25);$('shrink').onclick=()=>setZoom(zoom/1.25);
 $('fullBtn').onclick=()=>full(true);$('closeFull').onclick=()=>full(false);
 art.onpointerdown=e=>{
   if(!source||e.button!==0||!e.isPrimary)return;
   const r=art.getBoundingClientRect(),{w,h}=shape(),ps=panes(),p=ps.cut,x=(e.clientX-r.left)*w/r.width,y=(e.clientY-r.top)*h/r.height;
   const isTop=ps.showCut&&x>=p.x&&x<=p.x+p.w&&y>=p.y&&y<=p.y+p.h;
   const pan=space||displayPart()==='source'||e.altKey;
   gesture={pan,x:e.clientX,y:e.clientY,isTop,panX,panY,b:cfg,sx:w/r.width/p.w,sy:h/r.height/p.h,pane:p};
   art.setPointerCapture(e.pointerId)
 };
 art.onpointermove=e=>{
   if(!gesture||!art.hasPointerCapture(e.pointerId))return;
   const a=gesture,dx=e.clientX-a.x,dy=e.clientY-a.y;
   if(a.pan){panX=a.panX+dx;panY=a.panY+dy;requestPaint();return}
   const pp=a.pane,t=transform(pp,a.isTop);
   const lx=max(0,(t.w/pp.w-1)/2),ly=max(0,(t.h/pp.h-1)/2);
   change(a.isTop?{tx:clamp(a.b.tx+dx*a.sx,-.65,.65),ty:clamp(a.b.ty+dy*a.sy,-.65,.65)}:
    {px:clamp(a.b.px+dx*a.sx,-lx,lx),py:clamp(a.b.py+dy*a.sy,-ly,ly)},'drag',true)
 };
 art.onlostpointercapture=art.onpointercancel=art.onpointerup=()=>{activeGroup='';gesture=null};
 art.ondblclick=()=>{if(displayPart()==='poster')$('center').click();else resetZoom()};
 vp.onwheel=e=>{if(e.ctrlKey||e.metaKey){e.preventDefault();setZoom(zoom*Math.exp(-e.deltaY*.01))}}
}

const editor=$('editor'),ec=$('editCanvas'),ev=$('editView'),cursor=$('cursor');
function setBrush(mode){
 if(!edit)return;edit.mode=mode;
 all('[data-brush]').forEach(b=>flag(b,b.dataset.brush===mode));
 ec.style.cursor=mode==='pan'?'grab':'none';cursor.style.display='none'
}
function sizeEdit(){
 if(!edit)return;
 const s=min(ev.clientWidth/ec.width,ev.clientHeight/ec.height)*edit.mag/100;
 const w=ec.width*s,h=ec.height*s,dx=max(0,(w-ev.clientWidth)/2),dy=max(0,(h-ev.clientHeight)/2);
 edit.x=clamp(edit.x,-dx,dx);edit.y=clamp(edit.y,-dy,dy);
 Object.assign(ec.style,{width:w+'px',height:h+'px',left:((ev.clientWidth-w)/2+edit.x)+'px',top:((ev.clientHeight-h)/2+edit.y)+'px'});
 range($('mag'),edit.mag,'%')
}
function drawEdit(){
 if(!edit)return;
 const g=paint(ec),w=ec.width,h=ec.height,mask=edit.mask;
 g.clearRect(0,0,w,h);
 const preview=edit.line?mask:feather(mask,edit.soft);
 if($('showMask').checked){
   g.fillStyle='black';g.fillRect(0,0,w,h);g.drawImage(preview,0,0)
 }else{
   g.drawImage((edit.draft||source).photo,0,0,w,h);
   const overlay=paint(edit.overlay);
   overlay.fillStyle='#ff194b';overlay.fillRect(0,0,w,h);applyMask(overlay,preview,w,h);
   g.globalAlpha=.51;g.drawImage(edit.overlay,0,0);g.globalAlpha=1
 }
 $('stepBack').disabled=!edit.lines.length;$('stepFwd').disabled=!edit.future.length
}
function adjustMask(){
 if(!edit)return;
 range($('threshold'),edit.threshold,'%');range($('soft'),edit.soft,'');
 edit.mask=makeMask(edit);drawEdit()
}
function openEdit(draft=null){
 if(!source)return;
 const {mw,mh}=draft||source,selection=draft?{threshold:50,soft:0,lines:[]}:cfg.selection;
 edit={draft,...selection,lines:[...selection.lines],future:[],mode:'add',mag:100,x:0,y:0,overlay:canvas(mw,mh),line:null,drag:null};
 ec.width=mw;ec.height=mh;
 $('threshold').parentElement.hidden=!!(draft||source.hand);
 $('editTitle').textContent=draft?'手绘选区':'修整选区';$('editTitle').title='';
 $('showMask').checked=false;setBrush('add');editor.showModal();sizeEdit();adjustMask();
 range($('brushSize'),+$('brushSize').value,'');
}
function editStep(back){
 if(!edit||edit.line)return;
 const a=back?edit.lines:edit.future,b=back?edit.future:edit.lines;
 if(a.length){b.push(a.pop());adjustMask()}
}
function editControls(){
 $('retouch').onclick=()=>openEdit();
 new ResizeObserver(sizeEdit).observe(ev);
 $('stepBack').onclick=()=>editStep(true);$('stepFwd').onclick=()=>editStep(false);
 $('showMask').onchange=drawEdit;
 $('editCancel').onclick=()=>editor.close();
 editor.onclose=()=>{cursor.style.display='none';edit=null};
 $('editDone').onclick=()=>{
   if(!edit||edit.line)return;
   const {threshold,soft,lines}=edit;
   if(bounds(edit.mask).empty){$('editTitle').textContent='请先涂选主体';return}
   const selection={threshold,soft,lines:[...lines]};
   if(edit.draft)present(edit.draft,null,selection);else change({selection});
   switchView('poster');editor.close()
 };
 $('restoreMask').onclick=()=>{
   const base=edit.draft?{threshold:50,soft:0,lines:[]}:source.initial.selection;
   edit.lines=[...base.lines];edit.future=[];edit.threshold=base.threshold;edit.soft=base.soft;adjustMask()
 };
 for(const b of all('[data-brush]'))b.onclick=()=>setBrush(b.dataset.brush);
 $('brushSize').oninput=e=>range(e.target,+e.target.value,'');
 $('threshold').oninput=e=>{edit.threshold=+e.target.value;adjustMask()};
 $('soft').oninput=e=>{edit.soft=+e.target.value;range(e.target,edit.soft);drawEdit()};
 $('mag').oninput=e=>{edit.mag=+e.target.value;sizeEdit()};
 ev.onwheel=e=>{
  if(!edit)return;e.preventDefault();
  const b=ev.getBoundingClientRect(),x=e.clientX-b.left-b.width/2,y=e.clientY-b.top-b.height/2,old=edit.mag;
  edit.mag=clamp(round(old*Math.exp(-e.deltaY*.002)),100,600);
  edit.x=x-(x-edit.x)*edit.mag/old;edit.y=y-(y-edit.y)*edit.mag/old;
  sizeEdit();cursor.style.display='none'
 };
 function position(e){
   const b=ec.getBoundingClientRect(),box=ev.getBoundingClientRect(),s=ec.width/b.width;
   const d=+$('brushSize').value;
   Object.assign(cursor.style,{display:edit.mode==='pan'||edit.drag?'none':'block',width:d+'px',height:d+'px',left:e.clientX-box.left+'px',top:e.clientY-box.top+'px'});
   return {x:(e.clientX-b.left)*s,y:(e.clientY-b.top)*s,r:d*s/2}
 }
 ec.onpointerdown=e=>{
   if(!edit||!e.isPrimary||e.button!==0)return;
   ec.setPointerCapture(e.pointerId);
   if(edit.mode==='pan'||e.altKey||space){
     edit.drag={x:e.clientX-edit.x,y:e.clientY-edit.y};ec.style.cursor='grabbing';cursor.style.display='none';return
   }
   const p=position(e);edit.line={mode:edit.mode,pts:[p.x,p.y],r:p.r};
   stroke(paint(edit.mask),edit.line);drawEdit()
 };
 ec.onpointermove=e=>{
   if(!edit||!e.isPrimary)return;
   if(edit.drag){edit.x=e.clientX-edit.drag.x;edit.y=e.clientY-edit.drag.y;sizeEdit();return}
   const p=position(e);
   if(!edit.line)return;
   edit.line.pts.push(p.x,p.y);stroke(paint(edit.mask),edit.line,true);drawEdit()
 };
 ec.onpointerleave=()=>cursor.style.display='none';
 ec.onpointerup=ec.onpointercancel=ec.onlostpointercapture=()=>{
   if(!edit)return;
   if(edit.drag){edit.drag=null;setBrush(edit.mode)}
   if(edit.line){edit.lines.push(edit.line);edit.line=null;edit.future=[];drawEdit()}
 }
}
function exportSpec(){
 const part=$('part').value,layer=['subject','shadow','mask'].includes(part);
 let {w,h}=part==='poster'?shape():layer?{w:source.photo.width,h:source.photo.height}:panes()[part];
 const mult=layer?1:(+$('outputSize').value||2);
 return {part,layer,w:round(w*mult),h:round(h*mult),ext:layer?'png':$('format').value}
}
function showExport(){
 if(!source)return;
 const {part,w,h,layer}=exportSpec();
 $('outputSize').disabled=layer;
 $('format').disabled=layer;
 if(layer){
   $('format').value='png';
   if(!$('outputSize').querySelector('[value="native"]')){
     $('outputSize').appendChild(new Option('照片尺寸','native'))
   }
   $('outputSize').value='native'
 }else{
   const opt=$('outputSize').querySelector('[value="native"]');
   if(opt){opt.remove();$('outputSize').value='2';return showExport()}
 }
 $('outDimensions').textContent=w+' × '+h+' px';
 const c=$('exportThumb'),f=520/max(w,h);
 c.width=max(1,round(w*f));c.height=max(1,round(h*f));
 $('exportPreview').classList.toggle('alpha',part==='subject'||part==='shadow');draw(c,part)
}
function exportControls(){
 $('exportBtn').onclick=()=>{
   if(!source)return;
   $('part').value='poster';showExport();$('export').showModal()
 };
 $('part').onchange=$('format').onchange=$('outputSize').onchange=showExport;
 $('saveBtn').onclick=async()=>{
  const btn=$('saveBtn'),name=source.name,{part,w,h,ext}=exportSpec();
  const labels={poster:'剪影海报',cut:'主体排版',scene:'剪影场景',subject:'透明主体',shadow:'透明剪影',mask:'黑白蒙版'};
  btn.disabled=true;
  try{
   const c=canvas(w,h);draw(c,part);
   const blob=await new Promise(r=>c.toBlob(r,'image/'+ext,.965));
   if(!blob)throw new Error();
   const a=document.createElement('a');a.href=URL.createObjectURL(blob);
   a.download=name+'_'+labels[part]+(ext==='png'?'.png':'.jpg');
   document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
   $('export').close();say('已导出 '+labels[part]+' · '+w+' × '+h)
  }catch{$('export').close();say('导出失败，请尝试较小尺寸')}
  finally{btn.disabled=false}
 };
 $('helpBtn').onclick=()=>$('help').showModal();
 for(const b of all('.cancel'))b.onclick=()=>b.closest('dialog').close();
 for(const dialog of all('dialog'))dialog.addEventListener('click',e=>{
   if(e.target!==dialog)return;
   const r=dialog.getBoundingClientRect();
   if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close()
 })
}
function keyboard(){
 document.addEventListener('keydown',e=>{
  if(e.isComposing||/^(TEXTAREA|SELECT)$/.test(e.target.tagName)||e.target.type==='text'||e.target.id==='hexText')return;
  if(e.key==='Escape'){
   if(locked)$('cancelLoad').click();
   else if(!document.querySelector('dialog[open]'))full(false);
   return
  }
  if(locked||document.querySelector('dialog[open]:not(#editor)'))return;
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){
   e.preventDefault();edit?editStep(!e.shiftKey):travel(!e.shiftKey);return
  }
  if(e.code==='Space'&&!(e.target.tagName==='BUTTON'&&e.target.matches(':focus-visible'))&&e.target.type!=='checkbox'){
   e.preventDefault();space=true;if(!edit)requestPaint()
  }
 });
 const release=()=>{if(space){space=false;requestPaint()}};
 document.addEventListener('keyup',e=>{if(e.code==='Space')release()});window.addEventListener('blur',release)
}
addControls();connectInput();initCanvas();editControls();exportControls();keyboard();syncHistory();load(null,samples[0]);
})();
