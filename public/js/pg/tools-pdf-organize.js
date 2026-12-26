var file=null,ents=[],orig=[],hist=[],cache={},cacheQ=[],MAXC=600,pdoc=null,tok=0,job=null,WIN=120,start=0;
/* a big document is shown 120 pages at a time (a page of cards, with Next/Previous), so the screen stays light even with thousands of pages */
function put(k,c){if(!cache[k])cacheQ.push(k);cache[k]=c;while(cacheQ.length>MAXC)delete cache[cacheQ.shift()]}
function snap(){hist.push(JSON.stringify(ents));if(hist.length>40)hist.shift();$("undo").disabled=false}
function chg(fn,focus){snap();fn();$("ok").hidden=true;draw(focus)}
function say(el,t){$("err").hidden=el!=="err";$("ok").hidden=el!=="ok";if(el){$(el).textContent=t}}
$("f").addEventListener("change",async function(){
 var f=this.files[0];if(!f)return;say(null);
 try{
  var info=await DTApdfJob.run("open",{file:f,fid:DTApdfJob.fidOf(f)});file=f; /* read in the background worker, only the parts needed */
  var n=info.pages;ents=[];for(var i=0;i<n;i++)ents.push({s:i,r:0});orig=JSON.stringify(ents);hist=[];$("undo").disabled=true;cache={};cacheQ=[];start=0;
  $("ctl").hidden=false;$("dt").textContent=f.name;
  $("ti").value=info.title||"";$("au").value=info.author||"";
  draw();loadThumbs(f);
 }catch(e){file=null;$("ctl").hidden=true;say("err",DTApdfJob.explain(e,"Could not open this PDF. It may be damaged or password protected.","यह PDF नहीं खुली। फाइल खराब या पासवर्ड वाली हो सकती है।"))}
});
async function loadThumbs(f){
 var t=++tok;pdoc=null;
 try{
  var old=pdoc;if(old){pdoc=null;old.destroy()}
  var d=await DTApdfJob.view(f);if(t!==tok){d.destroy();return}pdoc=d;
  pumpTok=t;thumbW=d.numPages>200?150:240;pump();
 }catch(e){}
}
var pumpTok=0,thumbW=240,pumping=false,pt=0,TK=1;
function near(card){var r=card.getBoundingClientRect(),h=window.innerHeight||800;return r.bottom>-h&&r.top<2*h}
async function pump(){
 if(pumping||!pdoc)return;pumping=true;var t=pumpTok;
 try{for(;;){
  if(t!==tok||!pdoc)break;
  var card=null,cs=document.querySelectorAll(".pc");
  for(var q=0;q<cs.length;q++){var sv=+cs[q].dataset.s;if(sv>=0&&!cache[sv]&&near(cs[q])){card=cs[q];break}}
  if(!card)break;
  var i=+card.dataset.s+1;
  try{var pg=await pdoc.getPage(i),v0=pg.getViewport({scale:1}),vp=pg.getViewport({scale:thumbW/Math.max(v0.width,v0.height)});
   var c=document.createElement("canvas");c.width=Math.max(1,Math.round(vp.width));c.height=Math.max(1,Math.round(vp.height));
   await pg.render({canvasContext:c.getContext("2d"),viewport:vp}).promise;put(i-1,c);if(pg.cleanup)pg.cleanup()}
  catch(e){put(i-1,document.createElement("canvas"))}
  if(t!==tok)break;
  [].forEach.call(document.querySelectorAll('.pc[data-s="'+(i-1)+'"]'),fill);
  await new Promise(function(r){setTimeout(r,0)});
 }}finally{pumping=false}
}
function pumpSoon(){clearTimeout(pt);pt=setTimeout(pump,80)}
window.addEventListener("scroll",pumpSoon,{passive:true});window.addEventListener("resize",pumpSoon);
function fit(w,h,bw,bh){var k=Math.min(bw/w,bh/h,1);return[w*k,h*k]}
function fill(card){
 var tb=card.querySelector(".tb"),w=card.querySelector(".tw2"),s=+card.dataset.s,r=+card.dataset.r,c=cache[s];
 w.innerHTML="";
 if(s<0){var b=document.createElement("div");b.className="bl";b.textContent=L("Blank","खाली");w.appendChild(b);w.style.transform=r?"rotate("+r+"deg)"+(r%180?" scale(.8)":""):"";return}
 if(!c){var ph=document.createElement("div");ph.className="bl";ph.textContent=s+1;w.appendChild(ph);return}
 var x=document.createElement("canvas");x.width=c.width;x.height=c.height;x.getContext("2d").drawImage(c,0,0);
 var d=fit(c.width,c.height,112*TK,138*TK);x.style.width=d[0]+"px";x.style.height=d[1]+"px";w.appendChild(x);
 var sc=r%180?Math.min(112*TK/d[1],138*TK/d[0],1):1;w.style.transform=r?"rotate("+r+"deg) scale("+sc+")":"";
}
function win(){var n=ents.length;if(n<=150)return[0,n];start=Math.max(0,Math.min(start,Math.floor((n-1)/WIN)*WIN));return[start,Math.min(n,start+WIN)]}
function pager(w,n){
 var p=$("pgr");if(!p){p=document.createElement("div");p.id="pgr";p.className="seg";$("pg").parentNode.insertBefore(p,$("pg"))}
 p.hidden=n<=150;if(n<=150)return;p.innerHTML="";var last=Math.floor((n-1)/WIN)*WIN;
 function btn(txt,lab,to,dis){var b=document.createElement("button");b.type="button";b.className="btn";b.textContent=txt;b.setAttribute("aria-label",lab);b.disabled=dis;b.onclick=function(){start=to;draw()};p.appendChild(b)}
 btn("⏮",L("First pages","पहले पेज"),0,w[0]===0);btn("◀",L("Previous pages","पिछले पेज"),Math.max(0,w[0]-WIN),w[0]===0);
 var sp=document.createElement("span");sp.className="hint";sp.setAttribute("aria-live","polite");sp.textContent=L("Showing ","दिख रहे हैं ")+(w[0]+1)+"–"+w[1]+L(" of "," / ")+n;p.appendChild(sp);
 btn("▶",L("Next pages","अगले पेज"),Math.min(last,w[0]+WIN),w[1]>=n);btn("⏭",L("Last pages","आखिरी पेज"),last,w[1]>=n);
 var g=document.createElement("input");g.type="number";g.min=1;g.max=n;g.style.width="110px";g.placeholder=L("Go to page","पेज पर जाएं");g.setAttribute("aria-label",L("Go to page number, then press Enter","पेज नंबर लिखकर Enter दबाएं"));
 g.onkeydown=function(e){if(e.key==="Enter"){var v=Math.floor(+g.value);if(v>=1&&v<=n){start=Math.floor((v-1)/WIN)*WIN;draw()}}};p.appendChild(g);
}
function draw(focus){
 var g=$("pg");g.innerHTML="";var n=ents.length;
 if(focus&&n>150&&(focus[0]<start||focus[0]>=start+WIN))start=Math.floor(focus[0]/WIN)*WIN;
 var w=win();pager(w,n);
 $("info").textContent=L("Pages: ","पेज: ")+n+" • "+sizeOf(file.size);
 $("go").disabled=$("gi").disabled=!n;
 ents.slice(w[0],w[1]).forEach(function(e,j){var i=w[0]+j;
  var c=document.createElement("div");c.className="pc";c.dataset.s=e.s;c.dataset.r=e.r;c.draggable=true;
  c.innerHTML='<span class="nb">'+(i+1)+'</span><div class="tb"><div class="tw2"></div></div><div class="bt"></div>';
  var bt=c.querySelector(".bt");
  function B(k,txt,lab,fn,dis){var b=document.createElement("button");b.type="button";b.textContent=txt;b.title=b.ariaLabel=lab+" ("+(i+1)+")";b.dataset.k=k;if(dis)b.disabled=true;b.onclick=fn;bt.appendChild(b)}
  B("l","◀",L("Move left","बाएं ले जाएं"),function(){chg(function(){var t=ents[i];ents[i]=ents[i-1];ents[i-1]=t},[i-1,"l"])},i===0);
  B("r","▶",L("Move right","दाएं ले जाएं"),function(){chg(function(){var t=ents[i];ents[i]=ents[i+1];ents[i+1]=t},[i+1,"r"])},i===n-1);
  B("o","↻",L("Rotate","घुमाएं"),function(){chg(function(){ents[i].r=(ents[i].r+90)%360},[i,"o"])});
  B("c","⧉",L("Duplicate","कॉपी करें"),function(){chg(function(){ents.splice(i+1,0,{s:e.s,r:e.r})},[i+1,"c"])});
  B("a","+",L("Add blank page after","इसके बाद खाली पेज जोड़ें"),function(){chg(function(){ents.splice(i+1,0,{s:-1,r:0})},[i+1,"a"])});
  B("d","✕",L("Delete","हटाएं"),function(){chg(function(){ents.splice(i,1)},[Math.min(i,ents.length-1),"d"])});
  c.addEventListener("dragstart",function(ev){ev.dataTransfer.setData("text/plain",""+i);c.classList.add("drag")});
  c.addEventListener("dragend",function(){c.classList.remove("drag")});
  c.addEventListener("dragover",function(ev){ev.preventDefault();c.classList.add("over")});
  c.addEventListener("dragleave",function(){c.classList.remove("over")});
  c.addEventListener("drop",function(ev){ev.preventDefault();var from=+ev.dataTransfer.getData("text/plain");if(isNaN(from)||from===i)return;chg(function(){var m=ents.splice(from,1)[0];ents.splice(i,0,m)})});
  var tb=c.querySelector(".tb");if(e.s>=0){tb.classList.add("dzl-tap");tb.tabIndex=0;tb.setAttribute("role","button");tb.setAttribute("aria-label",L("View page ","पेज बड़ा देखें ")+(i+1));tb.onclick=function(){viewPage(ents[i],i)};tb.onkeydown=function(ev){if(ev.key==="Enter"||ev.key===" "){ev.preventDefault();viewPage(ents[i],i)}}}
  g.appendChild(c);fill(c);
 });
 if(focus){var cc=g.children[focus[0]-w[0]];if(cc){var bb=cc.querySelector('[data-k="'+focus[1]+'"]');if(bb&&!bb.disabled)bb.focus();else{var any=cc.querySelector("button:not(:disabled)");if(any)any.focus()}}}
 pumpSoon();
}
$("undo").onclick=function(){if(!hist.length)return;ents=JSON.parse(hist.pop());$("undo").disabled=!hist.length;draw()};
$("rall").onclick=function(){chg(function(){ents.forEach(function(e){e.r=(e.r+90)%360})})};
$("rev").onclick=function(){chg(function(){ents.reverse()})};
$("oe").onclick=function(){chg(function(){var o=[],e2=[];ents.forEach(function(e,i){(i%2===0?o:e2).push(e)});ents=o.concat(e2)})};
$("blank").onclick=function(){chg(function(){ents.push({s:-1,r:0})})};
$("rst").onclick=function(){chg(function(){ents=JSON.parse(orig)})};
$("pn").onchange=function(){$("pnw").hidden=!this.checked};
$("wm").oninput=function(){$("wmw").hidden=!this.value.trim()};
async function wmPng(text,size){
 var c=document.createElement("canvas"),x=c.getContext("2d"),fs=120;x.font="700 "+fs+"px sans-serif";var m=Math.ceil(x.measureText(text).width)+40;
 c.width=m;c.height=fs*1.5;x=c.getContext("2d");x.font="700 "+fs+"px sans-serif";x.fillStyle="#555";x.textBaseline="middle";x.textAlign="center";x.fillText(text,m/2,fs*.75);
 var b=await new Promise(function(r){c.toBlob(r,"image/png")});return{bytes:new Uint8Array(await b.arrayBuffer()),w:c.width,h:c.height};
}
function busy(btn,txt){var old=btn.textContent;btn.disabled=true;if(txt)btn.textContent=txt;return function(){btn.disabled=false;btn.textContent=old}}
function failed(e){if(e&&e.name==="Cancelled")say("ok",L("Cancelled.","रद्द किया गया।"));else say("err",DTApdfJob.explain(e,"Something went wrong. Try again.","कुछ गड़बड़ हुई। दोबारा कोशिश करें।"))}
$("go").onclick=async function(){
 say(null);if(!ents.length)return;var done=busy($("go"),L("Working...","काम हो रहा है...")),ui=DTApdfJob.progress($("err"),function(){if(job)job.cancel()});
 try{
  var pn=$("pn").checked?{start:Math.floor(+$("pns").value)||1,pos:$("pnpos").value,fmt:$("pnfmt").value}:null,wt=$("wm").value.trim(),wm=null;
  if(wt){var im=await wmPng(wt);wm={png:im.bytes,w:im.w,h:im.h,opacity:$("wmo").value/100,scale:+$("wms").value}}
  job=DTApdfJob.run("organize",{file:file,fid:DTApdfJob.fidOf(file),ents:ents,pn:pn,wm:wm,title:$("ti").value.trim(),author:$("au").value.trim()},{onProgress:function(f){ui.update(f)}});
  var res=await job;saveBlob(res.blob,baseName(file)+"-organized.pdf");say("ok",L("Done ✓ ","हो गया ✓ ")+res.pages+L(" pages"," पेज"))
 }catch(e){failed(e)}
 job=null;ui.end();done();
};
$("gi").onclick=async function(){
 say(null);var n=ents.length;if(!n)return;
 if(n>80){say("err",L("Too many pages for image export (max 80). Delete some pages first.","इमेज एक्सपोर्ट के लिए पेज बहुत ज़्यादा हैं (अधिकतम 80)। पहले कुछ पेज हटाएं।"));return}
 var done=busy($("gi")),ui=DTApdfJob.progress($("err"),function(){if(job)job.cancel()});
 try{
  if(!pdoc)pdoc=await DTApdfJob.view(file);
  var fl=[],p0=await pdoc.getPage(1),pad=String(n).length,fid=DTApdfJob.fidOf(file);
  for(var i=0;i<n;i++){
   $("gi").textContent=(i+1)+"/"+n;var e=ents[i],r;ui.update(i/n*0.9);
   if(e.s<0)job=DTApdfJob.run("renderBlob",{file:file,fid:fid,page:1,blank:true,scale:1.5,rotation:(p0.rotate+e.r)%360,mime:"image/jpeg",quality:.9,maxpx:4200,maxpix:24e6});
   else{var pg=await pdoc.getPage(e.s+1),v1=pg.getViewport({scale:1});
    job=DTApdfJob.run("renderBlob",{file:file,fid:fid,page:e.s+1,scale:Math.min(2,3000/Math.max(v1.width,v1.height)),rotation:(pg.rotate+e.r)%360,mime:"image/jpeg",quality:.9,maxpx:4200,maxpix:24e6})}
   r=await job;fl.push({name:baseName(file)+"-page-"+String(i+1).padStart(pad,"0")+".jpg",blob:r.blob});
  }
  job=DTApdfJob.run("zip",{files:fl});var z=await job;
  saveBlob(z.blob,baseName(file)+"-pages.zip");say("ok",L("Done ✓ ","हो गया ✓ ")+n+L(" images"," इमेज"));
 }catch(e){failed(e)}
 job=null;ui.end();done();
};

/* ---------- zoom ---------- */
/* the bar makes the page boxes smaller or bigger (they were drawn big enough to stay sharp); tapping a page opens it full screen with a real zoom */
if(window.DTAzoom)DTAzoom.create({stage:$("pg"),target:$("pg"),min:.7,max:1.8,levels:[.7,1,1.4,1.8],home:["Normal","सामान्य"],scroll:false,name:L("page size","पेज साइज़"),
 apply:function(z){TK=z;$("pg").style.setProperty("--k",z);$("pg").querySelectorAll(".pc").forEach(fill)}});
async function viewPage(e,i){
 if(!e||e.s<0||!pdoc||!window.DTAzoom)return;
 try{
  var pg=await pdoc.getPage(e.s+1),rot=(pg.rotate+e.r)%360,v0=pg.getViewport({scale:1,rotation:rot}),have=0,c=document.createElement("canvas");
  /* paint in a spare canvas and copy, so the picture never blinks while it is drawn again sharper */
  var paint=async function(px){var k=px/Math.max(v0.width,v0.height),vp=pg.getViewport({scale:k,rotation:rot}),o=document.createElement("canvas");o.width=Math.max(1,Math.round(vp.width));o.height=Math.max(1,Math.round(vp.height));
   await pg.render({canvasContext:o.getContext("2d"),viewport:vp}).promise;c.width=o.width;c.height=o.height;c.getContext("2d").drawImage(o,0,0);have=px};
  await paint(1400);
  DTAzoom.lightbox({canvas:c,title:L("Page ","पेज ")+(i+1),onClose:function(){if(pg.cleanup)pg.cleanup()},
   onZoom:function(z,fin){if(!fin)return;var want=Math.min(4096,Math.round(1400*Math.max(1,Math.min(z,3))));if(want>have*1.2)paint(want).catch(function(){})}});
 }catch(x){}
}
