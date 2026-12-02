var items=[],tm=null,busy=0,cur=null,ui=null;
/* the picture is read, shrunk and written by the image engine in a background worker (dta-img-job.js), so a 100 megapixel photo needs no more memory than a small one */
function opts(){
 var type=$("fmt").value,byT=$("mt").classList.contains("on"),mx=+$("mx").value||0,kb=+$("tk").value||100,a={maxSide:mx>0?mx:0,format:type==="image/webp"?"webp":"jpeg",bg:"#ffffff"};
 if(byT){a.maxBytes=Math.round(kb*1024);a.quality=95;a.minQuality=5}else a.quality=+$("q").value;
 return a;
}
function heavy(){return items.some(function(i){return i.f.size>6e6})}
function stopUi(){if(ui){ui.end();ui=null}}
async function run(){
 if(!items.length)return;var my=++busy,a=opts(),n=items.length,k=0;
 if(cur){cur.cancel();cur=null}stopUi();
 $("qv").textContent=$("q").value;$("err").hidden=true;
 ui=DTAimgJob.progress($("err"),function(){busy++;if(cur)cur.cancel();stopUi();$("err").hidden=false;$("err").textContent=DTAimgJob.explain({name:"Cancelled"})},700);
 function onP(f){if(my!==busy)return;if(ui)ui.update((k+f)/n)}
 for(var it of items){
  it.err=null;it.bad=false;
  try{cur=DTAimgJob.process(it.f,a,{onProgress:onP});var r=await cur;if(my!==busy)return;it.out=r.blob;it.res=r}
  catch(e){if(my!==busy||(e&&e.name==="Cancelled"))return;it.out=null;it.bad=true;it.err=DTAimgJob.explain(e,"Could not open this image.","यह इमेज नहीं खुल सकी।")}
  k++;
 }
 cur=null;stopUi();show();
}
function show(){
 var ok=items.filter(function(i){return i.out}),bad=items.filter(function(i){return i.bad}).length;
 if(!ok.length){$("err").hidden=false;$("err").textContent=(items[0]&&items[0].err)||L("Could not open this image.","यह इमेज नहीं खुल सकी।");$("res").hidden=true;return}
 var so=0,sn=0;ok.forEach(function(i){so+=i.f.size;sn+=i.out.size});
 var sv=(1-sn/so)*100;
 $("so").textContent=sizeOf(so);$("sn").textContent=sizeOf(sn);
 $("sv").textContent=sv>0?sv.toFixed(1)+" %":L("Already small. Try lower quality.","पहले से छोटी है। क्वालिटी कम करके देखें।");
 $("list").innerHTML="";
 ok.forEach(function(i){var d=document.createElement("div"),a=document.createElement("span"),b=document.createElement("b");a.textContent=i.f.name;b.textContent=sizeOf(i.f.size)+" → "+sizeOf(i.out.size)+(i.res&&i.res.fits===false?" ⚠":"");d.append(a,b);$("list").append(d)});
 var warn=ok.some(function(i){return i.res&&i.res.fits===false});
 if(bad||warn){$("err").hidden=false;$("err").textContent=(bad?bad+L(" file(s) could not be opened."," फाइल नहीं खुल सकीं।")+" ":"")+(warn?L("⚠ Some pictures could not be made as small as the target; they are at the lowest quality.","⚠ कुछ फोटो टारगेट जितनी छोटी नहीं हो सकीं; वे सबसे कम क्वालिटी पर हैं।"):"")}
 else $("err").hidden=true;
 var one=ok.length===1,big=one&&ok[0].res&&ok[0].res.w*ok[0].res.h>40e6;$("cmpw").hidden=!one||big;$("list").hidden=one;$("dz").hidden=one;
 if(one&&!big){if(items.u)URL.revokeObjectURL(items.u);items.u=URL.createObjectURL(ok[0].out);$("pv").src=items.u}
 $("dl").textContent=one?L("Download","डाउनलोड करें"):L("Download first","पहली डाउनलोड करें");$("dl").hidden=!one;
 $("res").hidden=false;
}
function later(ms){clearTimeout(tm);tm=setTimeout(run,heavy()?Math.max(ms,700):ms)}
$("f").addEventListener("change",async function(){
 var fs=[].slice.call($("f").files);if(!fs.length)return;
 $("dt").textContent=fs.length>1?fs.length+L(" photos selected"," फोटो चुनी गईं"):fs[0].name;
 items=fs.map(function(f){return{f:f}});$("ctl").hidden=false;run();
});
$("q").addEventListener("input",function(){$("qv").textContent=$("q").value;later(200)});
["fmt","mx","tk"].forEach(function(i){$(i).addEventListener("input",function(){later(300)})});
function mode(t){$("mt").classList.toggle("on",t);$("mq").classList.toggle("on",!t);$("bt").hidden=!t;$("bq").hidden=t;run()}
$("mq").onclick=function(){mode(false)};$("mt").onclick=function(){mode(true)};
function nm(i){return baseName(i.f)+"-compressed."+extOf(i.out.type)}
$("dl").onclick=function(){var i=items.find(function(x){return x.out});if(i)saveBlob(i.out,nm(i))};
$("dz").onclick=async function(){
 var fl=[];for(var i of items){if(i.out)fl.push({name:nm(i),data:new Uint8Array(await i.out.arrayBuffer())})}
 saveBlob(DTAzip.build(fl),"dtahub-compressed.zip");
};
document.addEventListener("langchange",function(){if(items.length)show()});
