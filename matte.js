// Fast RGB guided filtering for a soft, white-on-black segmentation mask.
// The low-resolution regression is evaluated against the full-resolution photo.
(() => {
  'use strict';
  const { min, max, round, floor } = Math;

  function canvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  }

  // Stream the local moments. Only one column sum per x and channel is stored.
  function boxes(w, h, r, channels, row, visit) {
    const cols = new Float64Array(channels*w), sums = new Float64Array(channels);
    for (let y = 0; y < min(r,h); y++) row(cols, y*w, 1);
    for (let y = 0; y < h; y++) {
      if (y+r < h) row(cols, (y+r)*w, 1);
      if (y > r) row(cols, (y-r-1)*w, -1);
      const height = min(y+r+1,h)-max(0,y-r);
      sums.fill(0);
      for (let x = 0; x < min(r,w); x++) {
        const start = x*channels;
        for (let j = 0; j < channels; j++) sums[j] += cols[start+j];
      }
      for (let x = 0; x < w; x++) {
        const right = (x+r)*channels, left = (x-r-1)*channels;
        if (x+r < w) for (let j = 0; j < channels; j++) sums[j] += cols[right+j];
        if (x > r) for (let j = 0; j < channels; j++) sums[j] -= cols[left+j];
        const width = min(x+r+1,w)-max(0,x-r);
        visit(sums, y*w+x, 1/(width*height));
      }
    }
  }

  function fit(rgb, gray, w, h, radius) {
    const coeff = new Float32Array(w*h*5);
    const eps = 64; // Regularizer in squared 8-bit image units.
    boxes(w,h,radius,14,(cols,offset,sign) => {
      for(let x = 0, i = 4*offset, j = 0; x < w; x++, i+=4, j+=14) {
        const r=rgb[i], g=rgb[i+1], b=rgb[i+2], p=gray[i];
        const sr=sign*r, sg=sign*g, sb=sign*b;
        cols[j]+=sr; cols[j+1]+=sg; cols[j+2]+=sb; cols[j+3]+=sign*p;
        cols[j+4]+=sr*r; cols[j+5]+=sr*g; cols[j+6]+=sr*b;
        cols[j+7]+=sg*g; cols[j+8]+=sg*b; cols[j+9]+=sb*b;
        cols[j+10]+=sr*p; cols[j+11]+=sg*p; cols[j+12]+=sb*p; cols[j+13]+=sign*p*p;
      }
    },(s,i,k) => {
      const p = s[3]*k, variance = s[13]*k-p*p;
      if (variance < 1) return;
      const r=s[0]*k, g=s[1]*k, b=s[2]*k;
      const rr=s[4]*k-r*r+eps, rg=s[5]*k-r*g, rb=s[6]*k-r*b;
      const gg=s[7]*k-g*g+eps, gb=s[8]*k-g*b, bb=s[9]*k-b*b+eps;
      const rp=s[10]*k-r*p, gp=s[11]*k-g*p, bp=s[12]*k-b*p;
      const a=gg*bb-gb*gb, d=rb*gb-rg*bb, e=rg*gb-gg*rb, f=rg*rb-rr*gb;
      const inv = 1/(rr*a+rg*d+rb*e);
      const ar=(a*rp+d*gp+e*bp)*inv;
      const ag=(d*rp+(rr*bb-rb*rb)*gp+f*bp)*inv;
      const ab=(e*rp+f*gp+(rr*gg-rg*rg)*bp)*inv;
      // A weak or unrelated image edge should not wash out fine matte detail.
      const weight=min(1,max(0,1.9*(ar*rp+ag*gp+ab*bp)/(variance+8)));
      // Recover a little of the contrast lost at the model's sample grid.
      const boost=weight*(1+.34*weight);
      const j = i*5;
      coeff[j]=boost*ar; coeff[j+1]=boost*ag; coeff[j+2]=boost*ab;
      coeff[j+3]=weight*p-boost*(r*ar+g*ag+b*ab); coeff[j+4]=weight;
    });
    const out = new Float32Array(coeff.length);
    boxes(w,h,radius,5,(cols,offset,sign) => {
      for(let j=0; j<cols.length; j++) cols[j] += sign*coeff[offset*5+j];
    },(s,i,k) => {
      for(let j=0; j<5; j++) out[i*5+j] = s[j]*k;
    });
    return out;
  }

  window.refineMatte = function refineMatte(photo, gray) {
    if (!(photo?.width && photo.height && gray?.width && gray.height)) throw new Error('照片或蒙版尺寸无效');
    const edge=max(photo.width,photo.height), scale=min(1,1500/edge);
    const width=max(1,round(photo.width*scale)), height=max(1,round(photo.height*scale));
    const small=min(1,720/edge);
    const w=max(1,round(photo.width*small)), h=max(1,round(photo.height*small));
    const out=canvas(width,height), ctx=out.getContext('2d',{willReadFrequently:true});
    const temp=canvas(w,h), t=temp.getContext('2d',{willReadFrequently:true});
    t.drawImage(photo,0,0,w,h);
    const rgb=t.getImageData(0,0,w,h).data;
    t.drawImage(gray,0,0,w,h);
    const low=t.getImageData(0,0,w,h).data;
    temp.width=temp.height=1;
    const radius=max(2,round(max(w,h)*.012));
    const a=fit(rgb,low,w,h,radius);
    ctx.drawImage(photo,0,0,width,height);
    const guide=ctx.getImageData(0,0,width,height).data;
    ctx.drawImage(gray,0,0,width,height);
    const result=ctx.getImageData(0,0,width,height), dst=result.data;
    const stepX=w/width, stepY=h/height, stride=w*5;
    for(let y=0, i=0; y<height; y++) {
      const v=max(0,min(h-1,(y+.5)*stepY-.5)), y0=floor(v);
      const fy=v-y0, y1=min(y0+1,h-1);
      for(let x=0; x<width; x++,i+=4) {
        const p=dst[i];
        const u=max(0,min(w-1,(x+.5)*stepX-.5)), x0=floor(u);
        const fx=u-x0, x1=min(x0+1,w-1);
        const j=y0*stride+x0*5, k=y0*stride+x1*5, l=y1*stride+x0*5, m=y1*stride+x1*5;
        if (a[j+4]+a[k+4]+a[l+4]+a[m+4] < .001) continue;
        const tl=(1-fx)*(1-fy), tr=fx*(1-fy), bl=(1-fx)*fy, br=fx*fy;
        let diff=0;
        for(let c=0; c<5; c++) {
          const mult=c<3?guide[i+c]:c===3?1:-p;
          diff+=mult*(tl*a[j+c]+tr*a[k+c]+bl*a[l+c]+br*a[m+c]);
        }
        // Restrict corrections away from the uncertain band.
        if ((p-127.5)*diff < 0) diff*=min(1,max(0,(min(p,255-p)-48)/44));
        const bound=min(125,8+1.65*min(p,255-p));
        dst[i]=dst[i+1]=dst[i+2]=p+max(-bound,min(bound,diff));
        dst[i+3]=255;
      }
    }
    ctx.putImageData(result,0,0);
    return out;
  };
})();
