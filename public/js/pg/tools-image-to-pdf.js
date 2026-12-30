var files=[],dragI=-1,adding=false;
function esc(s){return s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;")}
function dim(f){return f.w&&f.h?f.w+"×"+f.h+" · ":""}
function render(){
 $("vh").hidden=!files.length;
 $("list").innerHTML=files.map(function(f,i){
  return '<li draggable="true" data-i="'+i+'"><img class="th dzl-tap" tabindex="0" role="button" alt="'+esc(L("View larger: ","बड़ा देखें: ")+f.name)+'" src="'+f.url+'" style="transform:rotate('+f.rot+'deg)"><span class="nm">'+(i+1)+'. '+esc(f.name)+'<small>'+dim(f)+sizeOf(f.file.size)+'</small></span><button class="mini" data-i="'+i+'" data-a="r" aria-label="'+L("Rotate","घुमाएं")+'">⟳</button><button class="mini" data-i="'+i+'" data-a="u" aria-label="'+L("Up","ऊपर")+'">↑</button><button class="mini" data-i="'+i+'" data-a="d" aria-label="'+L("Down","नीचे")+'">↓</button><button class="mini" data-i="'+i+'" data-a="x" aria-label="'+L("Remove","हटाएं")+'">✕</button></li>'}).join("");
}
/* tap a photo to see it full screen and zoom in */
function view(i){
 var f=files[i];if(!f||!window.DTAzoom)return;
 var u=URL.createObjectURL(f.file);
 DTAzoom.lightbox({src:u,fallback:f.url,rot:f.rot,title:(i+1)+". "+f.name,onClose:function(){URL.revokeObjectURL(u)}});
}
$("list").addEventListener("keydown",function(e){var t=e.target.closest&&e.target.closest(".th");if(t&&(e.key==="Enter"||e.key===" ")){e.preventDefault();var li=t.closest("li");if(li)view(+li.dataset.i)}});
$("list").addEventListener("click",function(e){
 var im=e.target.closest(".th");if(im){var li=im.closest("li");if(li)view(+li.dataset.i);return}
 var b=e.target.closest("button");if(!b)return;
 var i=+b.dataset.i,a=b.dataset.a,t;
 if(a==="x"){URL.revokeObjectURL(files[i].url);files.splice(i,1)}
 else if(a==="r")files[i].rot=(files[i].rot+90)%360;
 else if(a==="u"&&i>0){t=files[i];files[i]=files[i-1];files[i-1]=t}
 else if(a==="d"&&i<files.length-1){t=files[i];files[i]=files[i+1];files[i+1]=t}
 render();
});
$("list").addEventListener("dragstart",function(e){var li=e.target.closest("li");if(li){dragI=+li.dataset.i;try{e.dataTransfer.setData("text/plain","x")}catch(x){}}});
$("list").addEventListener("dragover",function(e){if(dragI>-1)e.preventDefault()});
$("list").addEventListener("drop",function(e){var li=e.target.closest("li");if(!li||dragI<0)return;e.preventDefault();var m=files.splice(dragI,1)[0];files.splice(+li.dataset.i,0,m);dragI=-1;render()});

/* A format the background decoder cannot open (SVG, some phone formats): the page's own decoder makes a PNG copy of at most 2400 px. */
async function viaPage(f){
 var u=URL.createObjectURL(f);
 try{
  var im=await new Promise(function(res,rej){var i=new Image();i.onload=function(){res(i)};i.onerror=function(){rej(new Error("img"))};i.src=u});
  var w=im.naturalWidth||im.width,h=im.naturalHeight||im.height;if(!w||!h)throw new Error("img");
  var m=Math.max(w,h),k=m>2400?2400/m:1;w=Math.max(1,Math.round(w*k));h=Math.max(1,Math.round(h*k));
  var c=document.createElement("canvas");c.width=w;c.height=h;var x=c.getContext("2d");x.fillStyle="#fff";x.fillRect(0,0,w,h);x.drawImage(im,0,0,w,h);
  var b=await new Promise(function(r){c.toBlob(r,"image/png")});if(!b)throw new Error("img");
  return new File([b],f.name.replace(/\.[^.]+$/,"")+".png",{type:"image/png"});
 }finally{URL.revokeObjectURL(u)}
}
function memoryError(e){return !!e&&(e.name==="WorkerCrashed"||e.name==="RangeError"||/memory|allocation|too large/i.test(e.message||""))}
function busy(on){adding=on;$("go").disabled=on;$("clr").disabled=on}
/* Thumbnails are made in the background worker, three at a time, so the page stays responsive however many or how big the photos are.
   The list grows in the order the photos were chosen. */
async function addFiles(list){
 var bad=[],items=new Array(list.length),settled=new Array(list.length),next=0,done=0,flushed=0,stop=false,runs=[],total=0,ui=null,first=files.length;
 list.forEach(function(f){total+=f.size});
 busy(true);
 if(list.length>2||total>12*1048576)ui=DTApdfJob.progress($("err"),function(){stop=true;runs.forEach(function(r){try{r.cancel()}catch(e){}})});
 function thumb(f){var r=DTApdfJob.run("thumb",{file:f,size:160},{lane:"view"});runs.push(r);return r.then(function(v){runs.splice(runs.indexOf(r),1);return v},function(e){runs.splice(runs.indexOf(r),1);throw e})}
 function flush(){
  while(flushed<list.length&&settled[flushed]){if(items[flushed])files.push(items[flushed]);flushed++}
  if(done===list.length||done%8===0)render();
 }
 async function lane(){
  while(!stop){
   var i=next++;if(i>=list.length)return;
   var f=list[i],name=f.name,use=f,r=null;
   try{r=await thumb(use)}catch(e){
    if(stop)return;
    if(!memoryError(e)&&f.size<=30*1048576){try{use=await viaPage(f);r=await thumb(use)}catch(e2){if(stop)return;r=null;if(memoryError(e2))bad.push(name+L(" (too big for this device)"," (इस डिवाइस के लिए बहुत बड़ी)"));else bad.push(name)}}
    else bad.push(name+(memoryError(e)?L(" (too big for this device)"," (इस डिवाइस के लिए बहुत बड़ी)"):""));
   }
   if(r)items[i]={file:use,name:name,rot:0,url:URL.createObjectURL(r.blob),w:r.ow||0,h:r.oh||0};
   settled[i]=true;done++;if(ui)ui.update(done/list.length);flush();
  }
 }
 try{await Promise.all([lane(),lane(),lane()])}catch(e){}
 if(ui)ui.end();
 if(stop){ /* cancelled: keep what is ready, in order */
  for(var k=0;k<list.length;k++)if(items[k]&&files.indexOf(items[k])<0&&settled[k])files.push(items[k]);
  items.forEach(function(it){if(it&&files.indexOf(it)<0)URL.revokeObjectURL(it.url)});
 }
 render();busy(false);
 if(bad.length){$("err").hidden=false;$("err").textContent=L("Skipped (not a readable image): ","छोड़ी गईं (पढ़ने लायक इमेज नहीं): ")+bad.slice(0,4).join(", ")+(bad.length>4?"…":"")}
 else if(stop&&files.length===first){$("err").hidden=false;$("err").textContent=L("Cancelled.","रद्द किया गया।")}
}
$("f").addEventListener("change",function(){
 var inp=this,list=Array.prototype.slice.call(inp.files);inp.value="";$("err").hidden=true;$("ok").hidden=true;
 if(!list.length||adding)return;
 addFiles(list);
});
$("clr").onclick=function(){files.forEach(function(f){URL.revokeObjectURL(f.url)});files=[];render();$("err").hidden=true;$("ok").hidden=true};
$("go").onclick=async function(){
 var err=$("err"),ok=$("ok");err.hidden=true;ok.hidden=true;
 if(adding)return;
 if(!files.length){err.hidden=false;err.textContent=L("Add at least 1 photo.","कम से कम 1 फोटो जोड़ें।");return}
 var btn=$("go"),old=btn.textContent,job=null,ui=DTApdfJob.progress(err,function(){if(job)job.cancel()}),n=files.length;
 btn.disabled=true;$("clr").disabled=true;btn.textContent=L("Working...","काम हो रहा है...");
 try{
  job=DTApdfJob.run("imagesToPdf",{items:files.map(function(f){return{file:f.file,rot:f.rot}}),size:$("ps").value,margin:+$("mg").value,fill:$("fm").value==="fill",orient:$("or").value,quality:+$("qq").value,maxDim:2400},{onProgress:ui.update});
  var r=await job,nm=($("on").value.trim().replace(/[\\/:*?"<>|]+/g,"")||"dtahub-images").replace(/\.pdf$/i,"");
  saveBlob(r.blob,nm+".pdf");
  ok.hidden=false;ok.textContent=L("Done ✓ ","हो गया ✓ ")+n+L(" pages"," पेज")+" · "+sizeOf(r.blob.size);
 }catch(e){
  err.hidden=false;err.textContent=DTApdfJob.explain(e,"Could not create the PDF. Try fewer or smaller photos.","PDF नहीं बनी। कम या छोटी फोटो आज़माएं।");
 }
 ui.end();btn.disabled=false;$("clr").disabled=false;btn.textContent=old;
};
document.addEventListener("langchange",render);
