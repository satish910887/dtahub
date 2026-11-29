var file=null,total=0,outs=[],tok=0,cur=null;
/* biggest picture a page may become: iPhones/iPads allow about 16 megapixels in one canvas, other devices much more (the worker also retries smaller by itself if memory runs out) */
var IOS=/iP(hone|ad|od)/.test(navigator.userAgent)||(navigator.platform==="MacIntel"&&navigator.maxTouchPoints>1),MAXPX=IOS?4096:12000,MAXPIX=IOS?16e6:((navigator.deviceMemory||4)>=8?100e6:48e6);
function showErr(m){$("err").hidden=!m;$("err").textContent=m||"";if(m)$("ok").hidden=true}
function parse(s){
 var idx=[],parts=s.replace(/\s/g,"").split(",");
 for(var i=0;i<parts.length;i++){var p=parts[i];if(!p)continue;var m=p.match(/^(\d+)(?:-(\d+))?$/);if(!m)return null;var a=+m[1],b=m[2]?+m[2]:a;if(a<1||b<a||b>total)return null;for(var k=a;k<=b;k++)idx.push(k)}
 var seen={};return idx.filter(function(x){return seen[x]?0:(seen[x]=1)});
}
$("f").addEventListener("change",async function(){
 var f=this.files[0];if(!f)return;showErr("");
 if(f.type&&f.type!=="application/pdf"&&!/\.pdf$/i.test(f.name)){showErr(L("Please choose a PDF file.","कृपया PDF फाइल चुनें।"));return}
 try{
  var head=await f.slice(0,1024).text();
  if(head.indexOf("%PDF-")<0)throw{name:"NotPdf"};
  $("dt").textContent=L("Opening...","खुल रही है...");
  var d=await DTApdfJob.run("open",{file:f,fid:DTApdfJob.fidOf(f)},{lane:"view"}); /* read in the background worker, only the parts needed */
  file=f;total=d.pages;clearOuts();
  $("ctl").hidden=false;$("res").hidden=true;$("dt").textContent=f.name;
  $("info").textContent=L("Total pages: ","कुल पेज: ")+total+" • "+sizeOf(f.size);$("rg").value="1-"+Math.min(total,50);
 }catch(e){
  file=null;$("ctl").hidden=true;$("dt").textContent=L("Tap to choose a PDF","PDF चुनने के लिए टैप करें");
  showErr(e&&(e.code==="encrypted"||e.name==="PasswordException")?L("This PDF is password protected. Remove the password first, then try again.","यह PDF पासवर्ड वाली है। पहले पासवर्ड हटाएं, फिर कोशिश करें।"):L("Could not open this PDF. The file may be damaged.","यह PDF नहीं खुली। फाइल खराब हो सकती है।"));
 }
});
function clearOuts(){outs.forEach(function(o){URL.revokeObjectURL(o.u)});outs=[];$("lst").textContent=""}
$("all").onclick=function(){$("rg").value="1-"+total};
$("go").onclick=async function(){
 if(!file){showErr(L("Please choose a PDF first.","पहले PDF चुनें।"));return}
 var pages=parse($("rg").value);
 if(!pages){showErr(L("Pages must look like 1-3, 5, 8-10 and stay within 1 to ","पेज ऐसे लिखें: 1-3, 5, 8-10, और 1 से इतने के बीच रहें: ")+total);return}
 if(pages.length>200){showErr(L("Please pick at most 200 pages at a time.","एक बार में अधिकतम 200 पेज चुनें।"));return}
 var fmt=$("fm").value,mime=fmt==="png"?"image/png":fmt==="webp"?"image/webp":"image/jpeg",ext=fmt==="jpg"?"jpg":fmt,q=(+$("ql").value||90)/100,scale=(+$("dp").value||150)/72;
 showErr("");clearOuts();$("res").hidden=false;$("go").disabled=true;var my=++tok,base=baseName(file),skipped=0,old=$("go").textContent,fid=DTApdfJob.fidOf(file);
 var ui=DTApdfJob.progress($("err"),function(){tok++;if(cur)cur.cancel()});
 try{
  for(var n=0;n<pages.length;n++){
   if(my!==tok)break;
   $("go").textContent=L("Page ","पेज ")+pages[n]+" ("+(n+1)+"/"+pages.length+")";ui.update(n/pages.length);
   cur=DTApdfJob.run("renderBlob",{file:file,fid:fid,page:pages[n],scale:scale,mime:mime,quality:fmt==="png"?undefined:q,maxpx:MAXPX,maxpix:MAXPIX},{lane:"view"});
   var r=await cur,b=r.blob;if(r.shrunk)skipped++;
   var ex=b.type==="image/png"?"png":b.type==="image/webp"?"webp":"jpg"; /* a browser that cannot write WebP hands back PNG */
   var name=base+"-page-"+String(pages[n]).padStart(String(total).length,"0")+"."+ex,u=URL.createObjectURL(b);
   outs.push({name:name,blob:b,u:u,w:r.w,h:r.h});
   var row=document.createElement("div");row.className="pgl";
   var im=document.createElement("img");im.src=u;im.alt=L("Page ","पेज ")+pages[n];im.loading="lazy";
   var sp=document.createElement("span");sp.textContent=L("Page ","पेज ")+pages[n]+" • "+r.w+"×"+r.h+" • "+sizeOf(b.size);
   var a=document.createElement("button");a.type="button";a.className="btn";a.textContent=L("Download","डाउनलोड");a.onclick=(function(o){return function(){saveBlob(o.blob,o.name)}})(outs[outs.length-1]);
   row.append(im,sp,a);$("lst").appendChild(row);
  }
  $("zipw").hidden=outs.length<2;
  if(my!==tok){$("ok").hidden=false;$("ok").textContent=L("Cancelled. Pages done so far are listed below.","रद्द किया गया। अब तक के पेज नीचे दिए हैं।")}
  else{$("ok").hidden=false;$("ok").textContent=L("Done: ","तैयार: ")+outs.length+L(" image(s)."," इमेज।")+(skipped?L(" Some large pages were scaled down to fit your device's memory."," कुछ बड़े पेज आपके डिवाइस की मेमोरी के हिसाब से छोटे किए गए।"):"")}
 }catch(e){
  if(e&&e.name==="Cancelled"){$("zipw").hidden=outs.length<2;$("ok").hidden=false;$("ok").textContent=L("Cancelled. Pages done so far are listed below.","रद्द किया गया। अब तक के पेज नीचे दिए हैं।")}
  else showErr(DTApdfJob.explain(e,"Something went wrong while converting. Try a lower quality (DPI) or fewer pages.","बदलते समय गड़बड़ हुई। कम DPI या कम पेज से कोशिश करें।"));
 }finally{cur=null;ui.end();$("go").disabled=false;$("go").textContent=old}
};
$("zip").onclick=async function(){if(!outs.length)return;var b=$("zip"),old=b.textContent;b.disabled=true;
 try{var z=await DTApdfJob.run("zip",{files:outs.map(function(o){return{name:o.name,blob:o.blob}})});saveBlob(z.blob,baseName(file)+"-images.zip")}
 catch(e){showErr(DTApdfJob.explain(e,"Could not make the ZIP. Download the pages one by one.","ZIP नहीं बनी। पेज एक-एक करके डाउनलोड करें।"))}
 b.disabled=false};
$("fm").onchange=function(){$("qw").hidden=$("fm").value==="png"};
var rb=document.querySelector("[data-reset]");if(rb)rb.addEventListener("click",function(){tok++;if(cur)cur.cancel();clearOuts();file=null;$("f").value="";$("ctl").hidden=true;$("res").hidden=true;showErr("");$("dt").textContent=L("Tap to choose a PDF","PDF चुनने के लिए टैप करें")});
