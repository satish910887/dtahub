var items=[],tm=null,busy=0,cur=null,ui=null;
function wm(x,W,H){
 var t=$("wt").value.trim();if(!t)return;
 var fs=Math.max(12,Math.round(Math.min(W,H)*+$("ws").value)),p=$("wp").value,a=$("wo").value/100;
 x.save();x.font="700 "+fs+"px sans-serif";x.textBaseline="middle";x.globalAlpha=a;x.lineJoin="round";x.lineWidth=Math.max(2,fs/9);
 function put(px,py,al){x.textAlign=al;x.strokeStyle="rgba(0,0,0,.6)";x.strokeText(t,px,py);x.fillStyle="#fff";x.fillText(t,px,py)}
 var m=fs*.8;
 if(p==="br")put(W-m,H-m,"right");else if(p==="bl")put(m,H-m,"left");else if(p==="c")put(W/2,H/2,"center");
 else{x.translate(W/2,H/2);x.rotate(-Math.PI/6);var sx=x.measureText(t).width+fs*3,sy=fs*3.2,R=Math.hypot(W,H);for(var yy=-R;yy<R;yy+=sy){for(var xx=-R;xx<R;xx+=sx)put(xx,yy,"center")}}
 x.restore();
}
/* the watermark is drawn here on a transparent layer (it needs the page's canvas text); the engine puts it over the picture while it writes it */
async function dims(it){
 if(it.dm)return it.dm;
 try{var p=await DTAimgJob.probe(it.f);if(p.ow>0)return it.dm=[p.ow,p.oh]}catch(e){}
 var r=await DTAcore.files.loadImage(it.f);return it.dm=r.im?[r.im.naturalWidth||1000,r.im.naturalHeight||1000]:null;
}
async function layer(it){
 var t=$("wt").value.trim();if(!t)return null;
 var d=await dims(it);if(!d){var u=new Error("unreadable");u.name="ImageError";u.code="unreadable";throw u}
 if(d[0]*d[1]>DTAimgJob.limits().hold){var e=new Error("overlay");e.name="ImageError";e.code="toolarge";e.reason="overlay";throw e}
 var c=document.createElement("canvas");c.width=d[0];c.height=d[1];var x=c.getContext("2d",{willReadFrequently:true});wm(x,d[0],d[1]);
 return{rgba:x.getImageData(0,0,d[0],d[1]).data.buffer,w:d[0],h:d[1]};
}
function stopUi(){if(ui){ui.end();ui=null}}
async function run(){
 if(!items.length)return;var my=++busy,t=$("fmt").value,fm=t.replace("image/",""),n=items.length,k=0;
 if(cur){cur.cancel();cur=null}stopUi();
 $("qv").textContent=$("q").value;$("qbox").hidden=t==="image/png";$("bgbox").hidden=t!=="image/jpeg";
 ui=DTAimgJob.progress($("err"),function(){busy++;if(cur)cur.cancel();stopUi();$("err").hidden=false;$("err").textContent=DTAimgJob.explain({name:"Cancelled"})},700);
 function onP(f){if(my!==busy)return;if(ui)ui.update((k+f)/n)}
 for(var it of items){
  it.err=null;it.bad=false;
  try{
   var ov=await layer(it);if(my!==busy)return;
   cur=DTAimgJob.process(it.f,{format:fm,quality:+$("q").value,bg:$("bg").value,overlay:ov},{onProgress:onP,transfer:null});
   var r=await cur;if(my!==busy)return;it.out=r.blob;it.res=r;
  }catch(e){if(my!==busy||(e&&e.name==="Cancelled"))return;it.out=null;it.bad=true;it.err=DTAimgJob.explain(e,"Could not open this image. The file may be damaged or not an image.","यह इमेज खुल नहीं सकी। फ़ाइल खराब हो सकती है या इमेज नहीं है।")}
  k++;
 }
 cur=null;stopUi();
 var ok=items.filter(function(i){return i.out&&i.out.type===t});
 if(!ok.length){$("err").hidden=false;$("err").textContent=(items.find(function(i){return i.err})||{}).err||L("This format is not supported on your browser.","आपके ब्राउज़र में यह फॉर्मेट सपोर्ट नहीं है।");$("res").hidden=true;return}
 var nbad=items.length-ok.length;$("err").hidden=!nbad;if(nbad)$("err").textContent=nbad+L(" file(s) could not be converted."," फाइल नहीं बदल सकीं।");
 var one=ok.length===1,o=ok[0],big=one&&o.res&&o.res.w*o.res.h>40e6;
 $("info").textContent=ok.length>1?ok.length+L(" images converted to "," इमेज बदली गईं → ")+extOf(t).toUpperCase():(o.f.type||"image").replace("image/","").toUpperCase()+" → "+extOf(o.out.type).toUpperCase()+" • "+sizeOf(o.f.size)+" → "+sizeOf(o.out.size);
 $("pv").hidden=!one||big;$("list").hidden=one;$("dl").hidden=!one;$("dz").hidden=one;
 if(one&&!big){if(items.u)URL.revokeObjectURL(items.u);items.u=URL.createObjectURL(o.out);$("pv").src=items.u}
 $("list").innerHTML="";ok.forEach(function(i){var d=document.createElement("div"),a=document.createElement("span"),b=document.createElement("b");a.textContent=i.f.name;b.textContent=sizeOf(i.f.size)+" → "+sizeOf(i.out.size);d.append(a,b);$("list").append(d)});
 $("res").hidden=false;
}
$("f").addEventListener("change",async function(){
 var fs=[].slice.call($("f").files);if(!fs.length)return;
 $("dt").textContent=fs.length>1?fs.length+L(" photos selected"," फोटो चुनी गईं"):fs[0].name;
 items=fs.map(function(f){return{f:f}});$("ctl").hidden=false;run();
});
["fmt","bg","wp","ws"].forEach(function(i){$(i).addEventListener("input",run)});
function later(ms){clearTimeout(tm);tm=setTimeout(run,items.some(function(i){return i.f.size>6e6})?Math.max(ms,700):ms)}
$("wt").addEventListener("input",function(){later(250)});
$("wo").addEventListener("input",function(){later(200)});
$("q").addEventListener("input",function(){$("qv").textContent=$("q").value;later(200)});
function nm(i){return baseName(i.f)+"."+extOf(i.out.type)}
$("dl").onclick=function(){var i=items.find(function(x){return x.out});if(i)saveBlob(i.out,nm(i))};
$("dz").onclick=async function(){
 var t=$("fmt").value,fl=[];for(var i of items){if(i.out&&i.out.type===t)fl.push({name:nm(i),data:new Uint8Array(await i.out.arrayBuffer())})}
 saveBlob(DTAzip.build(fl),"dtahub-converted.zip");
};
document.addEventListener("langchange",function(){if(items.length)run()});
