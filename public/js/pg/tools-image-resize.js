var items=[],ratio=1,unit="px",MAXD=30000,MAXP=250e6,cur=null,ui=null;
var F={px:null,cm:2.54,mm:25.4,in:1};
function dpi(){return Math.min(1200,Math.max(30,+$("dpi").value||300))}
function toPx(v){return unit==="px"?v:v/F[unit]*dpi()}
function fromPx(v){return unit==="px"?Math.round(v):+(v*F[unit]/dpi()).toFixed(2)}
/* size of a picture from its header (nothing is decoded); pictures the engine cannot read are measured by the browser */
async function dims(f){
 try{var p=await DTAimgJob.probe(f);if(p.ow>0)return[p.ow,p.oh]}catch(e){}
 var r=await DTAcore.files.loadImage(f);return r.im?[r.im.naturalWidth||1000,r.im.naturalHeight||1000]:null;
}
function first(){return items.find(function(i){return i.dm})}
$("f").addEventListener("change",async function(){
 var fs=[].slice.call($("f").files);if(!fs.length)return;
 items=fs.map(function(f){return{f:f}});var i=null;
 for(var q of items){var d=await dims(q.f);if(d){q.dm=d;i=q;break}q.bad=true}
 if(!i){$("err").hidden=false;$("err").textContent=L("Could not open this image.","यह इमेज नहीं खुल सकी।");return}
 var f=i.f;ratio=i.dm[0]/i.dm[1];
 $("err").hidden=true;$("ctl").hidden=false;$("res").hidden=true;$("dt").textContent=fs.length>1?fs.length+L(" photos selected"," फोटो चुनी गईं"):f.name;
 $("w").value=fromPx(i.dm[0]);$("h").value=fromPx(i.dm[1]);
 $("orig").textContent=(fs.length>1?L("First image — ","पहली इमेज — "):"")+L("Original: ","असली: ")+i.dm[0]+" × "+i.dm[1]+" px • "+sizeOf(f.size);
 $("fmt").value=f.type==="image/png"?"image/png":f.type==="image/webp"?"image/webp":"image/jpeg";
});
$("w").addEventListener("input",function(){$("ps").value="";if($("lock").checked&&+$("w").value>0)$("h").value=fromPx(toPx(+$("w").value)/ratio)});
$("h").addEventListener("input",function(){$("ps").value="";if($("lock").checked&&+$("h").value>0)$("w").value=fromPx(toPx(+$("h").value)*ratio)});
$("un").onchange=function(){var w=toPx(+$("w").value),h=toPx(+$("h").value);unit=$("un").value;$("w").value=fromPx(w);$("h").value=fromPx(h)};
$("dpi").addEventListener("input",function(){if(unit!=="px"){}});
document.querySelectorAll(".p").forEach(function(b){b.onclick=function(){var i=first();if(!i)return;
 var p=+b.dataset.p/100;$("w").value=fromPx(i.dm[0]*p);$("h").value=fromPx(i.dm[1]*p);$("ps").value="";
}});
$("ps").onchange=function(){var v=$("ps").value;if(!v)return;var a=v.split("x");$("lock").checked=false;$("w").value=fromPx(+a[0]);$("h").value=fromPx(+a[1]);
 if($("fit").value==="stretch")$("fit").value="cover"};
function stopUi(){if(ui){ui.end();ui=null}}
$("go").onclick=async function(){
 var w=Math.round(toPx(+$("w").value)),h=Math.round(toPx(+$("h").value)),lock=$("lock").checked;
 if(!(w>0&&h>0)||w>MAXD||h>MAXD||w*h>MAXP){$("err").hidden=false;$("err").textContent=L("Enter width and height between 1 and 30000 px (at most 250 megapixels).","चौड़ाई और ऊंचाई 1 से 30000 px के बीच डालें (ज़्यादा से ज़्यादा 250 मेगापिक्सल)।");return}
 $("err").hidden=true;var t=$("fmt").value,fm=t.replace("image/",""),q=Math.min(100,Math.max(50,+$("q").value||92)),n=items.length,k=0,stop=false;
 $("go").disabled=true;stopUi();
 ui=DTAimgJob.progress($("err"),function(){stop=true;if(cur)cur.cancel()},700);
 function onP(f){if(ui)ui.update((k+f)/n)}
 try{
  for(var it of items){
   if(stop)break;
   it.out=null;it.err=null;
   if(!it.dm&&!it.bad){var d=await dims(it.f);if(d)it.dm=d;else it.bad=true}
   if(!it.dm){it.err=L("Could not open this image.","यह इमेज नहीं खुल सकी।");k++;continue}
   var W=w,H=lock?Math.max(1,Math.round(w*it.dm[1]/it.dm[0])):h;
   if(H>MAXD||W*H>MAXP){it.err=L("The result would be too large.","नतीजा बहुत बड़ा हो जाएगा।");k++;continue}
   try{cur=DTAimgJob.process(it.f,{w:W,h:H,fit:lock?"stretch":$("fit").value,bg:$("bg").value,format:fm,quality:q},{onProgress:onP});var r=await cur;it.W=r.w;it.H=r.h;it.out=r.blob}
   catch(e){if(e&&e.name==="Cancelled"){stop=true;break}it.err=DTAimgJob.explain(e,"Could not resize this image.","यह इमेज रीसाइज़ नहीं हो सकी।")}
   k++;
  }
 }finally{cur=null;stopUi();$("go").disabled=false}
 if(stop){$("err").hidden=false;$("err").textContent=DTAimgJob.explain({name:"Cancelled"});return}
 var ok=items.filter(function(i){return i.out}),one=ok.length===1,o=ok[0];
 if(!ok.length){var bad=items.find(function(i){return i.err});$("err").hidden=false;$("err").textContent=bad?bad.err:L("Could not open this image.","यह इमेज नहीं खुल सकी।");$("res").hidden=true;return}
 var nbad=items.length-ok.length;if(nbad){$("err").hidden=false;$("err").textContent=nbad+L(" file(s) could not be resized."," फाइल रीसाइज़ नहीं हो सकीं।")}
 var big=one&&o.W*o.H>40e6;
 $("info").textContent=one?o.W+" × "+o.H+" px • "+sizeOf(o.out.size):ok.length+L(" images resized"," इमेज रीसाइज़ हुईं");
 $("pv").hidden=!one||big;$("list").hidden=one;$("dl").hidden=!one;$("dz").hidden=one;
 if(one&&!big){if(items.u)URL.revokeObjectURL(items.u);items.u=URL.createObjectURL(o.out);$("pv").src=items.u}
 $("list").innerHTML="";ok.forEach(function(i){var d=document.createElement("div"),a=document.createElement("span"),b=document.createElement("b");a.textContent=i.f.name;b.textContent=i.W+"×"+i.H+" • "+sizeOf(i.out.size);d.append(a,b);$("list").append(d)});
 $("res").hidden=false;
};
function nm(i){return baseName(i.f)+"-"+i.W+"x"+i.H+"."+extOf(i.out.type)}
$("dl").onclick=function(){var i=items.find(function(x){return x.out});if(i)saveBlob(i.out,nm(i))};
$("dz").onclick=async function(){var fl=[];for(var i of items){if(i.out)fl.push({name:nm(i),data:new Uint8Array(await i.out.arrayBuffer())})}saveBlob(DTAzip.build(fl),"dtahub-resized.zip")};
function qsync(){$("qv").textContent=$("q").value;var png=$("fmt").value==="image/png";$("q").disabled=png;$("ql").style.opacity=png?".5":"1"}
$("q").addEventListener("input",qsync);$("fmt").addEventListener("change",qsync);qsync();
