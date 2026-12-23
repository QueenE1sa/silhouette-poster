// Refine the U²-NetP foreground from the full composition and a second, closer view.
(() => {
  'use strict';
  const {floor,ceil,min,max,round,abs}=Math;
  const clamp=(x,a=0,b=1)=>max(a,min(b,x));
  function canvas(w,h){
    const c=document.createElement('canvas');c.width=w;c.height=h;return c;
  }
  const paint=c=>c.getContext('2d',{willReadFrequently:true});
  const pixels=c=>paint(c).getImageData(0,0,c.width,c.height);
  function extent(data,w,h){
    const rows=new Uint32Array(h), cols=new Uint32Array(w);
    let area=0;
    for(let y=0,i=0;y<h;y++)for(let x=0;x<w;x++,i+=4){
      if(data[i]<85)continue;
      area++;rows[y]++;cols[x]++;
    }
    if(area<max(30,w*h*.00075)||area>w*h*.87)return null;
    const trim=hist=>{
      const budget=floor(.004*area);let start=0,end=hist.length-1;
      for(let n=0;n+hist[start]<=budget;start++)n+=hist[start];
      for(let n=0;n+hist[end]<=budget;end--)n+=hist[end];
      return [start,end+1]
    };
    const [x1,x2]=trim(cols),[y1,y2]=trim(rows);
    const side=max((x2-x1)*1.46,(y2-y1)*1.38,min(w,h)*.38);
    const cw=min(w,ceil(side)),ch=min(h,ceil(side));
    const left=clamp(round((x1+x2-cw)/2),0,w-cw),top=clamp(round((y1+y2-ch)/2),0,h-ch);
    return {left,top,cw,ch}
  }
  async function secondView(photo,w,h,box){
    const {left,top,cw,ch}=box;
    // Preserve aspect where possible. The second pass sees horizontally mirrored detail.
    const c=canvas(cw,ch),g=paint(c);
    g.imageSmoothingQuality='high';
    g.translate(cw,0);g.scale(-1,1);
    g.drawImage(photo,left*photo.width/w,top*photo.height/h,cw*photo.width/w,ch*photo.height/h,0,0,cw,ch);
    const mask=await window.SilhouetteEngine.segment(c);
    g.drawImage(mask,0,0,cw,ch);
    return pixels(c).data;
  }
  // Ignore dust and detached caption-like lines without selecting only the largest person.
  function clean(p,w,h){
    const n=w*h,queue=new Int32Array(n),mark=new Uint8Array(n),groups=[];
    let tail=0,largest=null;
    function visit(j){
      if(!mark[j]&&p[j*4]>=78){mark[j]=1;queue[tail++]=j}
    }
    for(let i=0;i<n;i++){
      if(mark[i]||p[i*4]<78)continue;
      const first=tail;
      let l=w,t=h,r=-1,b=-1;
      visit(i);
      for(let j=first;j<tail;j++){
        const k=queue[j],x=k%w,y=floor(k/w);
        l=min(l,x);r=max(r,x);t=min(t,y);b=max(b,y);
        if(x)visit(k-1);if(x<w-1)visit(k+1);
        if(y){visit(k-w);if(x)visit(k-w-1);if(x<w-1)visit(k-w+1)}
        if(y<h-1){visit(k+w);if(x)visit(k+w-1);if(x<w-1)visit(k+w+1)}
      }
      const group={l,t,r,b,first,end:tail,size:tail-first};
      if(!largest||group.size>largest.size)largest=group;
      groups.push(group)
    }
    if(!largest||largest.size<n*.006)return;
    const a=largest,margin=.025*max(w,h);
    for(const z of groups){
      if(z===a)continue;
      const far=max(a.l-z.r,z.l-a.r,a.t-z.b,z.t-a.b)>margin;
      const short=z.b-z.t+1;
      const caption=far&&short<h*.1&&short<(a.b-a.t)*.3&&
        z.r-z.l>3.25*short&&z.size<min(a.size*.47,n*.021);
      if(!caption&&!(far&&z.size<min(n*.00038,a.size*.012)))continue;
      for(let j=z.first;j<z.end;j++){
        const i=queue[j]*4;
        p[i]=p[i+1]=p[i+2]=p[i]*.14;
      }
    }
  }
  function combine(base,other,w,h,{left,top,cw,ch}){
    let both=0,union=0;
    for(let y=0,j=0;y<ch;y++)for(let x=0,i=4*((y+top)*w+left);x<cw;x++,i+=4,j+=4){
      const a=base[i]>125,b=other[j]>125;
      if(a||b)union++;
      if(a&&b)both++;
    }
    // Reject a second view that locked onto a different object or the whole background.
    const reliability=clamp((both/max(1,union)-.34)/.4);
    if(!reliability)return;
    const edge=max(1,min(cw,ch)*.075);
    for(let y=0,j=0;y<ch;y++){
      const padY=min(top?y:edge,top+ch<h?ch-1-y:edge);
      for(let x=0,i=4*((y+top)*w+left);x<cw;x++,i+=4,j+=4){
        const pad=min(padY,left?x:edge,left+cw<w?cw-1-x:edge);
        const a=base[i],b=other[j];
        const weight=(b>a?.67:.43)*reliability*clamp(pad/edge);
        base[i]=base[i+1]=base[i+2]=a+weight*(b-a)
      }
    }
  }
  window.enhanceMatte=async function enhanceMatte(photo,progress){
    const low=await window.SilhouetteEngine.segment(photo,progress);
    const {width:w,height:h}=low;
    try{
      const image=pixels(low),base=image.data;
      clean(base,w,h);
      const box=extent(base,w,h);
      if(box){
        progress?.('正在复核主体轮廓…');
        const other=await secondView(photo,w,h,box);
        combine(base,other,w,h,box);
        clean(base,w,h)
      }
      paint(low).putImageData(image,0,0)
    }catch(error){console.warn('局部复核不可用，已保留全图预测。',error)}
    progress?.('正在细化边缘…');
    try{return window.refineMatte(photo,low)}catch(error){return low}
  };
})();
