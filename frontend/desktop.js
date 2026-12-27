// Desktop part of the page. tools/sync-page.py inlines this into index.html.
const App=window.go.main.App;
let files=[],lastM=0,fromFile=false,busy=false;
const current=()=>files[$('scanFile').selectedIndex];
const stamp=ms=>{const d=new Date(ms);return d.toLocaleDateString()+' '+d.toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})};
const unbase64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
// Runs after "Use these prices". From then on, new scans of this realm load by themselves.
function applied(){if(fromFile)return;const f=current();if(!f)return;S.scanPath=f.path;S.scanM=lastM;S.realm=$('realm').value;save();showStatus(f)}
function showStatus(f){const auto=S.scanPath===f.path&&S.realm===$('realm').value;
  $('autoMsg').textContent=`Reading ${f.label}, saved ${stamp(lastM)}. `+(auto?'New scans load by themselves after you /reload or log out.':'Press "Use these prices" once, and new scans will load by themselves after that.')}
async function readScan(){const f=current();if(!f||busy)return;busy=true;
  try{const m=await App.ScanModified(f.path);$('impMsg').textContent='Reading '+f.label+'…';
    const txt=await bytesOf(unbase64(await App.ReadScan(f.path)));lastM=m;fromFile=false;
    if(!ingest(txt,f.label)){$('autoMsg').textContent='That scan has no prices yet. Scan the auction house, then type /reload.';return}
    // Only a scan newer than the last one used is applied, so prices edited by hand survive a restart.
    if(S.scanPath===f.path&&S.realm===$('realm').value&&pending?.length){if(m!==S.scanM)$('apply').click();else{$('apply').hidden=true;$('impMsg').textContent='You already have the prices from this scan.'}}
    showStatus(f)}
  catch(e){$('autoMsg').textContent="Couldn't read that scan: "+(e?.message||e)}
  finally{busy=false}}
async function find(){$('autoMsg').textContent='Looking for your scan…';
  try{files=await App.FindScans(S.wowPath||'')||[];
    $('scanWrap').hidden=files.length<2;$('reread').hidden=!files.length;
    if(!files.length){$('autoMsg').textContent="I couldn't find Auctionator.lua. If you haven't scanned with Auctionator yet, do that and type /reload. If you have, choose your World of Warcraft folder.";return}
    $('scanFile').innerHTML=files.map(f=>`<option>${esc(f.label)}</option>`).join('');
    const i=files.findIndex(f=>f.path===S.scanPath);$('scanFile').selectedIndex=i<0?0:i;await readScan()}
  catch(e){$('autoMsg').textContent='Search failed: '+(e?.message||e)}}
// Wait until the file has been still for 2 seconds, so a half-saved scan is never read.
setInterval(async()=>{const f=current();if(!f||busy||fromFile)return;
  try{const m=await App.ScanModified(f.path);if(m!==lastM&&Date.now()-m>2000)readScan()}catch(e){}},10000);
$('findBtn').addEventListener('click',find);
$('chooseBtn').addEventListener('click',async()=>{const p=await App.ChooseFolder().catch(()=>'');if(p){S.wowPath=p;save();find()}});
$('reread').addEventListener('click',readScan);
$('scanFile').addEventListener('change',readScan);
// A file picked by hand stays on screen until the app's own scan is asked for again.
$('file').addEventListener('change',()=>{fromFile=true},true);
document.addEventListener('click',e=>{const a=e.target.closest('a[href^="https://"]');if(a){e.preventDefault();window.runtime.BrowserOpenURL(a.href)}});
find();
