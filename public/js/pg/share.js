/* /share: where the Android share menu lands ("Share" on a photo or PDF, then DTAhub). The service worker parked the file in this
   browser a moment ago; here the person picks a tool for it. Nothing is uploaded. */
var box = document.getElementById("shareBox"), pick = document.getElementById("shareFile"), kept = null;
var L = function (a, b) { return DTAcore.i18n.L(a, b); };
function none(failed) {
  kept = null; pick.hidden = false;
  box.innerHTML = '<p class="hand-msg"></p>';
  box.firstChild.textContent = failed ? L("That file could not be received. Please choose it below.", "वह फाइल नहीं मिल पाई। कृपया नीचे से चुनें।") : L("No file is waiting here. Share a photo or PDF to DTAhub from your phone's share menu, or choose one below.", "यहां कोई फाइल इंतज़ार नहीं कर रही। फोन के शेयर मेन्यू से फोटो या PDF DTAhub को भेजें, या नीचे से चुनें।");
}
function show() { if (kept) DTAhand.chooser(kept, { into: box, src: "share" }); else none(false); }
var failedShare = /[?&]e=1/.test(location.search); /* the worker adds ?e=1 when it could not keep the file */
DTAhand.take().then(function (files) {
  try { history.replaceState(null, "", "/share"); } catch (e) { /* the address stays as it is */ }
  if (!files.length) return none(failedShare);
  kept = files; show();
}, function () { none(true); });
document.addEventListener("langchange", function () { if (kept) show(); else if (!pick.hidden) none(false); });
