// Pictures for the text-tool tests (scripts/ink-test.mjs, scripts/ink-ui-test.mjs). Everything is made here, nothing is downloaded:
// paper with grain and a light gradient, a pen drawn from a tiny stroke alphabet (a..z, 0..9), and a PNG writer.
// synthetic paper + pen text, no fonts needed: a tiny stroke alphabet drawn with soft edges
export function rng(seed){let s=seed>>>0;return()=>{s=(s+0x6D2B79F5)>>>0;let t=s;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296}}
// strokes in a 0..1 x 0..1.4 cell (x right, y down, baseline at y=1, x-height top at y=.4)
export const GL={a:[[[.8,.4],[.2,.5],[.15,.9],[.5,1],[.8,.75],[.85,1]]],b:[[[.2,0],[.2,1]],[[.2,.7],[.5,.4],[.85,.65],[.7,.95],[.2,.95]]],c:[[[.85,.5],[.4,.4],[.15,.7],[.4,1],[.85,.95]]],d:[[[.8,0],[.8,1]],[[.8,.7],[.5,.4],[.15,.65],[.3,.95],[.8,.95]]],e:[[[.15,.7],[.85,.7],[.7,.45],[.4,.4],[.15,.65],[.3,.97],[.85,.95]]],f:[[[.8,.1],[.5,0],[.4,.4],[.4,1]],[[.15,.5],[.8,.5]]],g:[[[.8,.4],[.8,1.3],[.5,1.4],[.2,1.3]],[[.8,.7],[.45,.4],[.15,.65],[.3,.95],[.8,.95]]],h:[[[.2,0],[.2,1]],[[.2,.6],[.5,.4],[.8,.6],[.8,1]]],i:[[[.5,.45],[.5,1]],[[.5,.2],[.5,.24]]],j:[[[.5,.45],[.5,1.25],[.2,1.35]],[[.5,.2],[.5,.24]]],k:[[[.2,0],[.2,1]],[[.8,.4],[.2,.75]],[[.4,.65],[.85,1]]],l:[[[.5,0],[.5,1]]],m:[[[.1,.4],[.1,1]],[[.1,.6],[.3,.4],[.5,.6],[.5,1]],[[.5,.6],[.7,.4],[.9,.6],[.9,1]]],n:[[[.2,.4],[.2,1]],[[.2,.6],[.5,.4],[.8,.6],[.8,1]]],o:[[[.5,.4],[.2,.55],[.2,.9],[.5,1],[.8,.9],[.8,.55],[.5,.4]]],p:[[[.2,.4],[.2,1.4]],[[.2,.55],[.55,.4],[.85,.65],[.7,.95],[.2,.9]]],q:[[[.8,.4],[.8,1.4]],[[.8,.55],[.45,.4],[.15,.65],[.3,.95],[.8,.9]]],r:[[[.25,.4],[.25,1]],[[.25,.6],[.5,.4],[.8,.45]]],s:[[[.8,.5],[.5,.4],[.2,.55],[.5,.7],[.8,.85],[.5,1],[.15,.9]]],t:[[[.45,.1],[.45,.9],[.7,1]],[[.2,.4],[.8,.4]]],u:[[[.2,.4],[.2,.8],[.5,1],[.8,.8]],[[.8,.4],[.8,1]]],v:[[[.15,.4],[.5,1],[.85,.4]]],w:[[[.1,.4],[.3,1],[.5,.55],[.7,1],[.9,.4]]],x:[[[.15,.4],[.85,1]],[[.85,.4],[.15,1]]],y:[[[.15,.4],[.5,1]],[[.85,.4],[.4,1.3],[.2,1.35]]],z:[[[.15,.4],[.85,.4],[.15,1],[.85,1]]],0:[[[.5,.1],[.2,.4],[.2,.8],[.5,1],[.8,.8],[.8,.4],[.5,.1]]],1:[[[.3,.3],[.55,.1],[.55,1]]],2:[[[.2,.3],[.5,.1],[.8,.3],[.2,1],[.85,1]]],3:[[[.2,.2],[.6,.1],[.75,.35],[.4,.55],[.8,.75],[.5,1],[.15,.9]]],4:[[[.7,1],[.7,.1],[.15,.7],[.9,.7]]],5:[[[.8,.1],[.25,.1],[.2,.5],[.6,.45],[.85,.7],[.6,1],[.15,.9]]],6:[[[.75,.1],[.3,.3],[.2,.8],[.5,1],[.8,.8],[.5,.55],[.2,.75]]],7:[[[.15,.1],[.85,.1],[.4,1]]],8:[[[.5,.1],[.2,.3],[.5,.5],[.8,.7],[.5,1],[.2,.7],[.5,.5],[.8,.3],[.5,.1]]],9:[[[.8,.4],[.5,.1],[.2,.3],[.5,.55],[.8,.4],[.7,.8],[.3,1]]]};
// paper: gradient light + grain + a faint ruled line option
export function paper(w,h,seed=1,o={}){const r=rng(seed),d=new Uint8ClampedArray(w*h*4),base=o.base||[238,232,214],dark=o.dark;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=(y*w+x)*4,g=1-(o.grad??.12)*(x/w)-(o.grad??.12)*.6*(y/h),n=(r()-.5)*(o.noise??8),
  c=dark?[40,44,52]:base;for(let k=0;k<3;k++)d[i+k]=Math.max(0,Math.min(255,c[k]*(dark?(1+.35*(x/w)):g)+n));d[i+3]=255}
 return{w,h,d}}
// draw a text string with pen colour; returns {boxes:[{ch,x0,y0,x1,y1}]} at the given x-height px; strokes drawn with soft 1px edge
export function pen(img,text,ox,oy,xh,o={}){const{w,h,d}=img,col=o.col||[25,40,150],sw=o.sw||Math.max(1.6,xh*.11),cellW=xh*(o.adv||1.15),rnd=rng(o.seed||7),sc=xh/.6,boxes=[];let cx=ox;
 const jit=o.jit??0, tl=Math.tan((o.lean||0)*Math.PI/180), ca=Math.cos((o.rot||0)*Math.PI/180), sa=Math.sin((o.rot||0)*Math.PI/180);
 for(const ch of text){ if(ch===" "){cx+=cellW*.8;continue}
  const g=GL[ch]; if(!g){cx+=cellW;continue}
  const dy=(rnd()-.5)*jit*xh, dx=(rnd()-.5)*jit*xh*.4, bx0=cx+dx, by=oy+dy, segs=[];
  const P=(u,v)=>{const x=bx0+u*sc*.8+(1-v)*sc*tl,y=by+(v-1)*sc,dx=x-ox,dy=y-oy;return[ox+dx*ca-dy*sa,oy+dx*sa+dy*ca]};
  for(const s of g)for(let k=0;k<s.length-1;k++){const a=P(s[k][0],s[k][1]),b=P(s[k+1][0],s[k+1][1]);segs.push([a[0],a[1],b[0],b[1]])}
  let mnx=1e9,mny=1e9,mxx=-1e9,mxy=-1e9;
  for(const q of segs){mnx=Math.min(mnx,q[0],q[2]);mxx=Math.max(mxx,q[0],q[2]);mny=Math.min(mny,q[1],q[3]);mxy=Math.max(mxy,q[1],q[3])}
  const pad=sw+2,X0=Math.max(0,Math.floor(mnx-pad)),X1=Math.min(w-1,Math.ceil(mxx+pad)),Y0=Math.max(0,Math.floor(mny-pad)),Y1=Math.min(h-1,Math.ceil(mxy+pad));
  for(let y=Y0;y<=Y1;y++)for(let x=X0;x<=X1;x++){let best=1e9;for(const q of segs){const vx=q[2]-q[0],vy=q[3]-q[1],L=vx*vx+vy*vy||1;let t=((x+.5-q[0])*vx+(y+.5-q[1])*vy)/L;t=Math.max(0,Math.min(1,t));const ex=q[0]+vx*t-x-.5,ey=q[1]+vy*t-y-.5,dd=Math.hypot(ex,ey);if(dd<best)best=dd}
    const a=Math.max(0,Math.min(1,sw/2+.5-best)); if(a>0){const i=(y*w+x)*4;for(let k=0;k<3;k++)d[i+k]=d[i+k]*(1-a)+col[k]*a}}
  boxes.push({ch,x0:mnx,y0:mny,x1:mxx,y1:mxy}); cx+=cellW }
 return{boxes,end:cx}}

export function blur(img,r){const{w,h,d}=img,o=Uint8ClampedArray.from(d);for(let y=0;y<h;y++)for(let x=0;x<w;x++){for(let k=0;k<3;k++){let s=0,n=0;for(let dy=-r;dy<=r;dy++)for(let dx=-r;dx<=r;dx++){const xx=x+dx,yy=y+dy;if(xx<0||yy<0||xx>=w||yy>=h)continue;s+=d[(yy*w+xx)*4+k];n++}o[(y*w+x)*4+k]=s/n}}img.d.set(o)}

/* PNG writer (RGBA, 8 bit) */
import zlib from "node:zlib";
function crc32(b) { let c, t = []; for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } let r = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) r = t[(r ^ b[i]) & 255] ^ (r >>> 8); return (r ^ 0xFFFFFFFF) >>> 0; }
function chunk(type, data) { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td)); return Buffer.concat([len, td, crc]); }
export function png(w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1); }
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ih), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
/* faint blue ruled lines on a paper picture */
export function rules(img, y0 = 190, gap = 110) {
  const { w, h, d } = img;
  for (let y = y0; y < h; y += gap) for (let x = 0; x < w; x++) for (let k = 0; k < 3; k++) { const i = (y * w + x) * 4 + k; d[i] = d[i] * .82 + (k == 2 ? 50 : 20) * .18; }
  return img;
}
/* a note: ruled paper with three lines of pen writing (baselines at y = 300, 520, 740, x-height 52 px) */
export function note(seed = 11) {
  const W = 1600, H = 1000, img = rules(paper(W, H, seed, { noise: 7, grad: .14 }));
  pen(img, "the quick brown fox", 120, 300, 52, { jit: .05 });
  pen(img, "jumps over the lazy dog", 120, 520, 52, { jit: .05, seed: 9 });
  pen(img, "meet me at 5 pm", 120, 740, 52, { jit: .05, seed: 3 });
  return img;
}
