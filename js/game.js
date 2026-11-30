/* ===================================================================
   game.js — Virtual Conductor: gameplay screen.
   Your conducting beat rate → music tempo (yourBPM/refBPM), hand height → volume.
   Scored on three things: holding the hall's charted tempo (it changes by section),
   landing each down-stroke on the beat markers, and matching the dynamics zone.
   The KO bar ends the concert at 0; rank B or better unlocks the next hall.
   =================================================================== */
import * as E from "./engine.js?v=81";

/* ---- configuration (parameterized; menus will set these later) ---- */
const CONFIG = {
  stage: "VIENNA — GROSSER MUSIKVEREINSSAAL",
  conductor: "KARAJAN",
  bpm: 120,                 // TARGET tempo; bundled MP3 analyzes as a stable ~120 BPM reference
  gameSeconds: 99,
  assets:{ backdrop:"assets/backdrop.png", music:"assets/music.mp3", title:"assets/piece.mid", intro:"assets/intro.mp4" },
};
const $ = id => document.getElementById(id);

/* ===================== Menu data (halls + conductors) =====================
   Selection overwrites CONFIG before a round. Every image is optional — a
   missing file falls back to a drawn/CSS placeholder (see buildMenus onerror).
   `id` = lowercase key used for asset paths (assets/halls/<id>.png, etc.). */
// bpm = beat rate of the hall's own recording (assets/halls/<id>.mp3, credits in assets/halls/CREDITS.md).
// chart = looped sections of [beats, target rate (× CONFIG.bpm), dynamic p|mf|f];
// win scales every judging window (smaller = stricter). Halls unlock in order (see hallLocked).
const C=(...s)=>s.map(([beats,rate,dyn])=>({beats,rate,dyn}));
const HALLS = [
  { id:"vienna",   city:"VIENNA",    hallName:"Grosser Musikvereinssaal", country:"Vienna, Austria", backdrop:"assets/backdrop.png", bpm:120, win:1.2,
    chart:C([32,1,"mf"],[16,1,"f"],[16,.92,"p"],[16,1,"mf"],[16,1.08,"f"],[16,1,"p"]) },
  { id:"berlin",   city:"BERLIN",    hallName:"Philharmonie",             country:"Berlin, Germany", backdrop:"assets/halls/berlin.png", bpm:115, title:"Beethoven — Eroica Symphony, Scherzo", win:1.1,
    chart:C([16,1,"mf"],[16,1.1,"f"],[16,.9,"p"],[16,1,"mf"],[8,1.12,"f"],[8,.94,"p"]) },
  { id:"newyork",  city:"NEW YORK",  hallName:"Carnegie Hall",            country:"New York, USA",   backdrop:"assets/halls/newyork.png", bpm:123, title:"Sousa — The Stars and Stripes Forever", win:1,
    chart:C([16,1,"f"],[12,1.12,"f"],[12,.88,"p"],[8,1.05,"mf"],[8,1.15,"f"],[12,.92,"p"],[8,1,"mf"]) },
  { id:"montreal", city:"MONTREAL",  hallName:"Maison Symphonique",       country:"Montreal, Canada", backdrop:"assets/halls/montreal.png", bpm:132, title:"Bizet — Carmen, Prelude", win:.95,
    chart:C([16,1,"p"],[8,1.08,"mf"],[8,1.16,"f"],[12,.9,"p"],[8,1.1,"f"],[8,.86,"p"],[12,1,"mf"]) },
  { id:"lahti",    city:"LAHTI",     hallName:"Sibelius Hall",            country:"Lahti, Finland",  backdrop:"assets/halls/lahti.png", bpm:136, title:"Grieg — Peer Gynt, Anitra's Dance", win:.9,
    chart:C([16,.94,"p"],[8,.86,"p"],[8,1.04,"mf"],[8,1.18,"f"],[8,.9,"mf"],[8,1.12,"f"],[8,.84,"p"]) },
  { id:"tokyo",    city:"TOKYO",     hallName:"Suntory Hall",             country:"Tokyo, Japan",    backdrop:"assets/halls/tokyo.png", bpm:75, title:"Mozart — The Marriage of Figaro, Overture", win:.85,
    chart:C([12,1.06,"f"],[8,1.2,"f"],[8,.9,"p"],[6,1.14,"mf"],[6,.84,"p"],[8,1.18,"f"],[8,.96,"mf"]) },
];
// interior = preview image (reuse the backdrop); music/piece optional per hall
// (assets/halls/<id>.mp3 / .mid) — falls back to the shared track + synth score.
for(const h of HALLS){ h.interior=h.backdrop; h.flagImg="assets/flags/"+h.id+".png";
  h.music="assets/halls/"+h.id+".mp3"; h.piece="assets/halls/"+h.id+".mid"; }
HALLS[0].music="assets/music.mp3";   // Vienna ships the bundled track
HALLS[0].interior="assets/halls/vienna.png";  // grid preview uses the hall photo; gameplay keeps backdrop.png

const CONDUCTORS = [   // cosmetic only — name + portrait, no gameplay effect
  { id:"karajan",   name:"KARAJAN",   born:["5 April 1908","Salzburg, Austria"], orchestra:"Berlin Philharmonic", style:"Burnished, architectural, high-gloss intensity." },
  { id:"bernstein", name:"BERNSTEIN", born:["25 August 1918","Lawrence, USA"], orchestra:"New York Philharmonic", style:"Explosive theatrical energy and elastic pulse." },
  { id:"rattle",    name:"RATTLE",    born:["19 January 1955","Liverpool, England"], orchestra:"London Symphony Orchestra", style:"Clear textures, vivid color, modern precision." },
  { id:"dutoit",    name:"DUTOIT",    born:["7 October 1936","Lausanne, Switzerland"], orchestra:"Orchestre symphonique de Montréal", style:"Luminous orchestral colour, razor-clean precision." },
  { id:"ozawa",     name:"OZAWA",     born:["1 September 1935","Shenyang, China"], orchestra:"Boston Symphony Orchestra", style:"Fluid gesture, bright sonority, athletic drive." },
  { id:"abbado",    name:"ABBADO",    born:["26 June 1933","Milan, Italy"], orchestra:"Lucerne Festival Orchestra", style:"Transparent phrasing, chamber-like balance, lyric sweep." },
];
for(const c of CONDUCTORS){ c.portrait="assets/conductors/"+c.id+".png"; c.hero="assets/conductors/"+c.id+"-hero.png"; }
const SHARED_MUSIC="assets/music.mp3", SHARED_PIECE="assets/piece.mid", SHARED_BPM=120;
let selHall=0, selCond=0;   // menu cursor positions

/* ---- progression: per-hall best score/rank; rank B+ in a hall unlocks the next ---- */
const PROG_KEY="vc.progress.v1", RANKS=["D","C","B","A","S"], UNLOCK_RANK="B";
const rankIdx=r=>RANKS.indexOf(r);
let progress=loadProgress();
function loadProgress(){ let p={}; try{ p=JSON.parse(localStorage.getItem(PROG_KEY)||"{}")||{}; }catch(e){}
  if(!p.best) p.best={};
  const old=+(localStorage.getItem("vc.hi")||0);   // migrate the old single hi-score → Vienna (no rank, so no unlock)
  if(old && !p.best.vienna) p.best.vienna={score:old, rank:""};
  return p; }
function saveProgress(){ try{ localStorage.setItem(PROG_KEY, JSON.stringify(progress)); }catch(e){} }
const hallBest=h=>progress.best[h.id]||{score:0,rank:""};
const hallLocked=i=>i>0 && rankIdx(hallBest(HALLS[i-1]).rank)<rankIdx(UNLOCK_RANK);

/* ---- tuning ---- */
const RATE_MIN=0.7, RATE_MAX=1.4;                // wide enough that both dragging and rushing can leave the window
const RATE_EASE=0.15, VOL_ATTACK=0.4, VOL_RELEASE=0.35;
const RATE_CHG_MIN=0.012, VOL_CHG_MIN=0.02;
const MATCH_WIN=0.18, JUDGE_WIN=0.09;            // |rate−target|: scoring window / "ON TEMPO" window (× hall win)
const PERFECT_WIN=0.16, GOOD_WIN=0.30;           // per-beat timing error as a fraction of the beat (× hall win)
const RAMP_BEATS=2, SETTLE_BEATS=8, EASE_WIN=2;   // tempo change: ramp length, then windows stay widened while you settle
const LOOK_MS=2600, HIT_F=0.88;                  // beat markers: lookahead, hit-line position down the highway
const GRACE_S=6, FEVER_KO=95, FEVER_MULT=1.5;    // no judging before your first beat (max 6s); full KO bar = score bonus
const DYN={ p:[0.2,0.58], mf:[0.35,0.85], f:[0.62,1] };   // target volume band per dynamic
const RANK_MIN=[["S",85],["A",70],["B",52],["C",35]];
const BEAT_AMP=0.04, BEAT_BUF=3;
const HAND_MOTION_MIN=0.045, MOTION_TEMPO_SCALE=0.55;
const PRAISE=["Perfect!","In Time!","Precise!","Maestro!","Brilliant!","Magnificent!","Splendid!",
  "Inspired!","Exquisite!","Sublime!","Virtuoso!","Masterful!","Flawless!","Transcendent!","Legendary!"];
const PRAISE_HOLD=3.5, PRAISE_COOLDOWN=7000;   // need 3.5s on-tempo, ≥7s between pop-ups

/* ---- built-in fallback piece (Ode to Joy) ---- */
const BUILTIN={ notes:[
  [0,64,1],[1,64,1],[2,65,1],[3,67,1],[4,67,1],[5,65,1],[6,64,1],[7,62,1],
  [8,60,1],[9,60,1],[10,62,1],[11,64,1],[12,64,1.5],[13.5,62,0.5],[14,62,2],
  [0,48,4,1,32],[4,43,4,1,32],[8,48,4,1,32],[12,43,4,1,32],
], lenBeats:16, bpm:100 };

/* ---- DOM ---- */
const video=$("video"), gameCamera=$("gameCamera"), introVideo=$("introVideo"), playIntroBtn=$("playIntroBtn"), field=$("field"), fctx=field.getContext("2d"), preview=$("previewTrails"), pctx=preview.getContext("2d"), back=$("backdrop"), song=$("song");
const condGrid=$("condGrid"), hallGrid=$("hallGrid");
let hasMusic=false, levelHist=[], waveFrame=[];

/* ---- state ---- */
let state="intro";                // intro | title | stageselect | conductorselect | instructions | loading | countdown | playing | results
let introDone=false;
let cameraReady=false, cameraStarting=null, trackingReady=false, trackingStarting=null;
let piece=BUILTIN, loopBeats=16;
let curRate=1, curVol=0.8, volTarget=0.8, scoreBeat=-1e-4, lastScoreT=0, lastFrameT=0;
let score=0, ko=60, streak=0, maxStreak=0;
let curHall=HALLS[0], chart=curHall.chart, chartLen=1, chartBeat=0;
let started=false, tempoCredit=0, dynOK=0, dynSm=0.6, dynHit=false, expBeats=0, nBeat={perfect:0,good:0,miss:0};
let gridAnchor=0, gridMissRun=0, beatFx={t:0,text:"",col:"#fff"};
let playTime=0, playStart=0, countdownEnd=0;
let judge={text:"",cls:"",dev:0};
let onTempoRun=0, lastPraise=-9999, lastPraiseIdx=-1;
let musicPlaying=false, lastVolSent=-1, hudTick=0, renderTick=0, lastResults=null;

/* ===================== boot ===================== */
const MENU_STATES=new Set(["intro","title","stageselect","conductorselect","instructions"]);
const SCREENS=["introScreen","desktopOnlyScreen","titleScreen","stageSelect","conductorSelect","instructions","loadScreen","results"];
E.setBeatParams(BEAT_AMP, BEAT_BUF);   // Beat mode tuning
buildMenus();
$("playIntroBtn").onclick=playIntro;
$("skipIntroBtn").onclick=skipIntro;
$("toStageBtn").onclick=goConductorSelect;
$("instStartBtn").onpointerdown=unlockGameplayAudio;
$("instStartBtn").onclick=()=>{ unlockGameplayAudio(); beginGame(); };
$("instBackBtn").onclick=goStageSelect;
$("retryBtn").onpointerdown=unlockGameplayAudio;
$("retryBtn").onclick=()=>{ unlockGameplayAudio(); beginGame(); };
$("menuBtn").onclick=goTitle;
$("stageBackBtn").onclick=goConductorSelect;
$("stageSelectBtn").onclick=()=>{ if(applySelection()) goInstructions(); };
$("condBackBtn").onclick=goTitle;
$("condContinueBtn").onclick=goStageSelect;
window.addEventListener("keydown", onKey);
resize(); window.addEventListener("resize", resize);
loadBackdrop(); startIntro();
requestAnimationFrame(loop);

function resize(){
  const mob=isMobileDevice(), ios=E.isIOSDevice();
  field.width=ios?480:mob?640:1280; field.height=ios?300:mob?400:800;
  preview.width=ios?384:mob?480:640; preview.height=ios?288:mob?360:480;
}
function trackingVideo(){ return ($("stage").classList.contains("gameplayCamera") && gameCamera.srcObject)? gameCamera : video; }
function detectInterval(){ return isMobileDevice()?E.DETECT_INTERVAL_MS:0; }
function loadBackdrop(){ back.style.display=""; back.onerror=()=>{ back.style.display="none"; }; back.src=CONFIG.assets.backdrop; }

/* ===================== Menus (title / conductor / stage select) ===================== */
function showScreen(name){ for(const s of SCREENS){ const el=$(s); if(el) el.style.display=(s===name)?"":"none"; } }
function isMobileDevice(){ return navigator.userAgentData?.mobile===true || /Android|iPhone|iPad|iPod|IEMobile|Opera Mini/i.test(navigator.userAgent) || (navigator.platform==="MacIntel" && navigator.maxTouchPoints>1); }
function isDesktopPlayable(){ return !isMobileDevice(); }
function afterIntro(){ if(isDesktopPlayable()) goConductorSelect(); else showDesktopOnly(); }
function showDesktopOnly(){ state="desktopOnly"; showScreen("desktopOnlyScreen"); }
function startIntro(){
  state="intro";
  showScreen("introScreen");
  if(!introVideo){ introDone=true; afterIntro(); return; }
  introDone=false;
  if(playIntroBtn) playIntroBtn.style.display="";
  $("skipIntroBtn").style.display="none";
  introVideo.src=CONFIG.assets.intro; introVideo.currentTime=0; introVideo.muted=false; introVideo.volume=1;
  introVideo.onended=finishIntro; introVideo.onerror=()=>{ introDone=true; afterIntro(); };
  const p=introVideo.play(); if(p && p.then) p.then(()=>{ if(playIntroBtn) playIntroBtn.style.display="none"; $("skipIntroBtn").style.display=""; }).catch(()=>{});
}
function playIntro(){
  if(state!=="intro" || !introVideo) return;
  if(introDone){ afterIntro(); return; }
  introVideo.muted=false; introVideo.volume=1;
  const p=introVideo.play(); if(p && p.then) p.then(()=>{ if(playIntroBtn) playIntroBtn.style.display="none"; $("skipIntroBtn").style.display=""; }).catch(()=>{});
}
function finishIntro(){
  if(state!=="intro") return;
  introDone=true;
  if(playIntroBtn) playIntroBtn.style.display="";
  $("skipIntroBtn").style.display="none";
  if(isMobileDevice()) afterIntro();
}
function skipIntro(){
  if(state!=="intro") return;
  if(introVideo) introVideo.pause();
  introDone=true;
  afterIntro();
}

// hide a broken <img> (mirrors the backdrop onerror), then (re)load src
function setImg(el, src, fallback){ if(!el) return; const ph=el.parentElement?.querySelector(".initials"); el.style.display="";
  el.onload=()=>{ if(ph) ph.style.display="none"; };
  el.onerror=()=>{ if(fallback && el.src.indexOf(fallback)===-1){ el.onerror=null; setImg(el, fallback); return; }
    el.style.display="none"; if(ph) ph.style.display="flex"; }; el.src=src; }

function buildMenus(){
  // title logo: if it loads, swap out the CSS-text wordmark; if not, hide the img
  const tl=$("titleLogo");
  if(tl){ tl.onload=()=>{ const t=$("titleText"); if(t) t.style.display="none"; };
          tl.onerror=()=>{ tl.style.display="none"; }; tl.src="assets/title.png"; }
  if(hallGrid){
    hallGrid.innerHTML=HALLS.map((h,i)=>
      `<button class="hallCard" data-i="${i}"><span class="hthumb"><span class="initials">${h.city[0]}</span><img alt=""><span class="previewLock" aria-hidden="true">LOCKED</span></span><span class="hlabel"><span class="hname">${h.city}</span><span class="hsub">${h.hallName}</span><span class="hsub hbest"></span></span></button>`).join("");
    hallGrid.querySelectorAll(".hallCard").forEach(card=>{ const i=+card.dataset.i;
      setImg(card.querySelector("img"), HALLS[i].interior);
      card.onmouseenter=()=>{ selHall=i; refreshStageSel(); };
      card.onclick=()=>{ selHall=i; refreshStageSel();
        if(isMobileDevice()) return;
        if(hallLocked(i)) return;
        if(applySelection()) goInstructions(); }; });
  }
  // conductor cards
  condGrid.innerHTML=CONDUCTORS.map((c,i)=>
    `<button class="condCard" data-i="${i}"><span class="cthumb"><span class="initials">${c.name[0]}</span><img alt=""></span><span class="cname">${c.name}</span></button>`).join("");
  condGrid.querySelectorAll(".condCard").forEach(card=>{ const i=+card.dataset.i;
    setImg(card.querySelector("img"), CONDUCTORS[i].portrait);
    card.onmouseenter=()=>{ selCond=i; refreshCondSel(); };
    card.onclick=()=>{ selCond=i; refreshCondSel(); if(!isMobileDevice()) goStageSelect(); }; });
}
function refreshStageSel(){
  const h=HALLS[selHall];
  if(hallGrid) hallGrid.querySelectorAll(".hallCard").forEach((c,i)=>{ const lk=hallLocked(i), b=hallBest(HALLS[i]);
    c.classList.toggle("sel", i===selHall); c.classList.toggle("locked", lk); c.setAttribute("aria-disabled", lk?"true":"false");
    c.querySelector(".hbest").textContent=lk? "RANK "+UNLOCK_RANK+" IN "+HALLS[i-1].city : b.score? "BEST "+(b.rank?b.rank+" · ":"")+b.score : "NOT PLAYED"; });
  const locked=hallLocked(selHall);
  $("hpCityName").textContent=h.city; $("hpHall").textContent=h.hallName; $("hpCountry").textContent=h.country+(h.title?" · ♪ "+h.title:"");
  $("hpInit").textContent=h.city[0]; setImg($("hpInterior"), h.interior);
  const selBtn=$("stageSelectBtn");
  if(selBtn){ selBtn.disabled=locked; selBtn.textContent=locked?"LOCKED":"SELECT"; }
}
function stepHallGrid(dx,dy){
  const cols=3, N=HALLS.length, row=Math.floor(selHall/cols), col=selHall%cols;
  let nr=row+dy, nc=col+dx;
  if(nc<0||nc>=cols) return;
  const ni=nr*cols+nc;
  if(ni<0||ni>=N) return;
  selHall=ni; refreshStageSel();
}
function refreshCondSel(){
  const c=CONDUCTORS[selCond], h=HALLS[selHall];
  condGrid.querySelectorAll(".condCard").forEach((el,i)=>el.classList.toggle("sel", i===selCond));
  $("csName").textContent=c.name; $("csInitials").textContent=c.name[0]; setImg($("csPortraitImg"), c.hero, c.portrait);
  $("csBornDate").textContent=c.born[0]; $("csBornPlace").textContent=c.born[1]; $("csOrchestra").textContent=c.orchestra; $("csStyle").textContent=c.style;
  $("csHallName").textContent=h.city+" — "+h.hallName; $("csHallInit").textContent=h.city[0]; setImg($("csHallImg"), h.interior);
}
function setCameraPreview(on){ $("stage").classList.toggle("cameraLive", !!on); if(!on) pctx.clearRect(0,0,preview.width,preview.height); }
function setMobileGameplay(on){ document.body.classList.toggle("mobileGameplay", !!on && isMobileDevice()); }
function setGameplayCamera(on){ $("stage").classList.toggle("gameplayCamera", !!on);
  if(on && video.srcObject){
    if(gameCamera.srcObject!==video.srcObject) gameCamera.srcObject=video.srcObject;
    video.pause();
    gameCamera.play().catch(()=>{});
  }else{
    gameCamera.pause();
    if(video.srcObject && state==="instructions") video.play().catch(()=>{});
  } }
function goTitle(){ setMobileGameplay(false); setCameraPreview(false); setGameplayCamera(false); state="title"; showScreen("titleScreen"); }
function goStageSelect(){ setMobileGameplay(false); setCameraPreview(false); setGameplayCamera(false); state="stageselect"; refreshStageSel(); showScreen("stageSelect"); }
function goConductorSelect(){ if(!isDesktopPlayable()) return showDesktopOnly(); setMobileGameplay(false); setCameraPreview(false); setGameplayCamera(false); state="conductorselect"; refreshCondSel(); showScreen("conductorSelect"); }
function goInstructions(){ if(!isDesktopPlayable()) return showDesktopOnly(); state="instructions"; refreshInstructions(); showScreen("instructions"); setCameraPreview(true);
  muteSong(); if(!pendingMusicLoad) pendingMusicLoad=preloadMusic();
  ensureCamera().catch(e=>{ $("instCamera").textContent="CAMERA ERROR: "+e.message; }); }
function refreshInstructions(){
  $("instCamera").textContent="CENTER YOURSELF AND KEEP BOTH HANDS IN THE CAMERA VIEW";
}
async function ensureCamera(){
  if(cameraReady) return;
  if(!cameraStarting) cameraStarting=E.startCamera(video).then(()=>{ cameraReady=true; }).finally(()=>{ cameraStarting=null; });
  await cameraStarting;
}
async function ensureTracking(){
  if(trackingReady) return;
  if(!trackingStarting) trackingStarting=E.initTracking().then(()=>{ trackingReady=true; }).finally(()=>{ trackingStarting=null; });
  await trackingStarting;
}

// write the chosen hall + conductor into CONFIG (per-hall music/piece, shared fallback)
function applySelection(){
  const h=HALLS[selHall], c=CONDUCTORS[selCond];
  if(hallLocked(selHall)) return false;
  CONFIG.bpm=h.bpm; curHall=h; chart=h.chart; chartLen=chart.reduce((a,s)=>a+s.beats,0);
  CONFIG.stage=h.city+" — "+h.hallName.toUpperCase();
  CONFIG.conductor=c.name;
  CONFIG.assets.backdrop=h.backdrop;
  CONFIG.assets.music=h.music||SHARED_MUSIC;
  CONFIG.assets.piece=h.piece||SHARED_PIECE;
  loadBackdrop();
  return true;
}

function onKey(e){
  if(!MENU_STATES.has(state)) return;
  if(["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"," "].includes(e.key)) e.preventDefault();
  if(state==="intro"){ if(e.key==="Escape") skipIntro(); else if(e.key==="Enter"||e.key===" ") playIntro(); return; }
  if(state==="desktopOnly") return;
  if(state==="title"){ if(e.key==="Enter"||e.key===" ") goConductorSelect(); return; }
  if(state==="stageselect"){
    const cols=3;
    if(e.key==="ArrowRight") stepHallGrid(1,0);
    else if(e.key==="ArrowLeft") stepHallGrid(-1,0);
    else if(e.key==="ArrowDown") stepHallGrid(0,1);
    else if(e.key==="ArrowUp") stepHallGrid(0,-1);
    else if(e.key==="Enter"||e.key===" "){ if(applySelection()) goInstructions(); }
    else if(e.key==="Escape") goConductorSelect();
    return;
  }
  if(state==="conductorselect"){
    const N=CONDUCTORS.length, cols=3;
    if(e.key==="ArrowRight"){ selCond=(selCond+1)%N; refreshCondSel(); }
    else if(e.key==="ArrowLeft"){ selCond=(selCond+N-1)%N; refreshCondSel(); }
    else if(e.key==="ArrowDown"){ selCond=(selCond+cols)%N; refreshCondSel(); }
    else if(e.key==="ArrowUp"){ selCond=(selCond+N-cols)%N; refreshCondSel(); }
    else if(e.key==="Enter"||e.key===" ") goStageSelect();
    else if(e.key==="Escape") goTitle();
    return;
  }
  if(state==="instructions"){
    if(e.key==="Enter"||e.key===" ") beginGame();
    else if(e.key==="Escape") goStageSelect();
  }
}

async function beginGame(){
  if(!isDesktopPlayable()) return showDesktopOnly();
  if(state!=="instructions" && state!=="results") return;
  unlockGameplayAudio();
  setCameraPreview(false);
  state="loading"; showScreen("loadScreen"); setStatus("Loading model…");
  let musicLoad;
  try{
    const audioReady=E.resume(); musicLoad=pendingMusicLoad;
    await audioReady; await ensureCamera(); await ensureTracking();
  }
  catch(e){ song.pause(); pendingMusicLoad=null; state="instructions"; showScreen("instructions"); setCameraPreview(cameraReady); $("instCamera").textContent="CAMERA/MODEL ERROR: "+e.message; return; }
  // prefer a dropped MP3 (Recording mode); else fall back to the synth score
  const loaded=await musicLoad; hasMusic=!!loaded;
  CONFIG.bpm = loaded===curHall.music ? curHall.bpm : SHARED_BPM;   // shared-track / synth fallback runs at the shared tempo
  pendingMusicLoad=null;
  console.log("[VC] music load:", hasMusic, "readyState", song.readyState, "src", song.currentSrc);
  if(hasMusic){ song.currentTime=0; song.pause(); muteSong(); }
  else song.pause();
  if(!hasMusic){ await loadPiece(); loopBeats=Math.max(1, Math.round(piece.lenBeats)); }
  console.log("[VC] mode:", hasMusic?"RECORDING (music.mp3)":"SYNTH (fallback)");
  score=0; ko=75; streak=0; maxStreak=0; playTime=0; curRate=1; curVol=0.8; volTarget=0.8;
  chartBeat=0; started=false; tempoCredit=0; dynOK=0; dynSm=0.6; dynHit=false; expBeats=0; nBeat={perfect:0,good:0,miss:0};
  gridAnchor=0; gridMissRun=0; beatFx={t:0,text:"",col:"#fff"}; $("resNote").textContent="";
  scoreBeat=-1e-4; judge={text:"",cls:"",dev:0};
  onTempoRun=0; lastPraise=-9999; $("praise").style.animation="none"; $("praise").textContent="";
  E.resetBeats(); E.resetMotion(); E.resetDetectThrottle(); E.resetTrails();
  musicPlaying=false; lastVolSent=-1; curRate=1;
  setStatus(""); showScreen(null);
  setGameplayCamera(true); setMobileGameplay(true);
  state="countdown"; countdownEnd=performance.now()+3000;
}
async function loadPiece(){
  piece=BUILTIN;
  try{ const r=await fetch(CONFIG.assets.piece); if(r.ok){ piece=E.parseMidi(await r.arrayBuffer()); } }catch(e){}
}
function tryLoadMusic(src){
  return new Promise(res=>{
    let done=false;
    const finish=ok=>{ if(done) return; done=true; res(ok?src:""); };   // resolves to the src that loaded ("" = none)
    song.src=src;
    song.onloadeddata=()=>finish(true);
    song.onerror=()=>finish(false);
    song.load();
    setTimeout(()=>finish(song.readyState>=2), 3500);
  });
}
let pendingMusicLoad=null;
function muteSong(){ lastVolSent=0; E.setMasterVolume(0); }
function setSongAudible(v){
  const vol=E.clamp(v,0,1);
  if(vol>0 && Math.abs(vol-lastVolSent)<VOL_CHG_MIN) return;
  lastVolSent=vol; E.setMasterVolume(vol);
}
function preloadMusic(){
  song.loop=true; song.preservesPitch=true; song.webkitPreservesPitch=true;
  const src=CONFIG.assets.music;   // hall recording → shared recording → (false) synth score
  return tryLoadMusic(src).then(ok=> ok || src===SHARED_MUSIC ? ok : tryLoadMusic(SHARED_MUSIC));
}
function unlockGameplayAudio(){
  E.ensureAudio(); E.unlockSession(); E.resume();
  try{ E.connectMedia(song); }catch(e){ console.warn("[VC] connectMedia failed:", e.message); }
  muteSong();
  if(!pendingMusicLoad) pendingMusicLoad=preloadMusic();
  // iOS: silent unlock during the user gesture (muted play → pause)
  if(song.readyState>=2 && song.paused){
    const wasMuted=song.muted; song.muted=true;
    const p=song.play();
    if(p&&p.then) p.then(()=>{ song.pause(); song.currentTime=0; song.muted=wasMuted; muteSong(); }).catch(()=>{ song.muted=wasMuted; });
  }
}
function drawInstructionPreview(){
  pctx.clearRect(0,0,preview.width,preview.height);
}

/* ===================== main loop ===================== */
function loop(){
  requestAnimationFrame(loop);
  const now=performance.now();
  const dt=lastFrameT? Math.min(0.1,(now-lastFrameT)/1000) : 0; lastFrameT=now;
  const mob=isMobileDevice();
  if(MENU_STATES.has(state)){ muteSong(); setMobileGameplay(false);
    if(!mob || ++renderTick%2===0) fctx.clearRect(0,0,field.width,field.height);
    if(state==="instructions") drawInstructionPreview();
    document.body.classList.remove("gameplay"); return; }
  let results=null;
  if(state==="playing"){ results=E.detect(trackingVideo(), now, detectInterval()); lastResults=results; }
  if(state==="playing") E.updateTrails(results, now);

  if(state==="loading" || state==="countdown"){
    if(hasMusic && !song.paused){ song.pause(); musicPlaying=false; }
    muteSong();
  }

  if(state==="countdown" && now>=countdownEnd){
    state="playing"; playStart=now; lastScoreT=now; document.body.classList.add("gameplay");
    curVol=0; volTarget=0.8; muteSong(); musicPlaying=false; lastVolSent=-1;
  }

  if(state==="playing"){
    const motionThr=mob?HAND_MOTION_MIN:E.MOTION_MIN;
    const {moving:handsMoving, motion}=E.handsAreMoving(results, now, motionThr);
    E.detectBeats(results, now, onBeat);
    const bs=E.beatState(), tg=targetAt(chartBeat);
    if(gridAnchor && now-gridAnchor>1.5*beatMs()){   // marker went by with no stroke; after two the pulse goes dormant
      beatMiss("MISS", now); gridAnchor = ++gridMissRun>=2 ? 0 : gridAnchor+beatMs(); }
    const hh=E.handHeight(results);
    const med = bs.bpm ? 60000/bs.bpm : 600;
    const beatTimeout = Math.max(1500, 2.2*med);
    const recentBeat = bs.last && (now-bs.last)<beatTimeout;
    const conducting = bs.n>=1 && recentBeat;
    const motionRate = handsMoving ? E.clamp(1+(motion-motionThr)*MOTION_TEMPO_SCALE, RATE_MIN, RATE_MAX) : 1;
    const targetRate = conducting && bs.bpm ? E.clamp(bs.bpm/CONFIG.bpm, RATE_MIN, RATE_MAX)
      : handsMoving ? motionRate : 1;
    curRate += (targetRate-curRate)*(1-Math.pow(1-RATE_EASE, dt*60));
    if(hh.present){ volTarget=E.clamp(0.2+0.8*hh.height,0.2,1); dynSm+=(volTarget-dynSm)*Math.min(1,dt*4); }
    if(handsMoving) chartBeat+=(CONFIG.bpm/60)*curRate*dt;   // chart follows the music, which only moves while you do
    if(handsMoving) curVol+=(volTarget-curVol)*VOL_ATTACK;
    else curVol+=(0-curVol)*VOL_RELEASE;
    const rate=E.clamp(curRate, RATE_MIN, RATE_MAX);
    if(hasMusic){
      if(handsMoving){
        if(!musicPlaying){
          muteSong();
          song.play().then(()=>{ musicPlaying=true; setSongAudible(curVol); }).catch(e=>console.warn("[VC] play:", e.message));
        }else setSongAudible(curVol);
        if(Math.abs(rate-song.playbackRate)>RATE_CHG_MIN) song.playbackRate=rate;
      }else if(musicPlaying || !song.paused){
        muteSong(); song.pause(); musicPlaying=false;
        if(song.playbackRate!==1){ song.playbackRate=1; curRate=1; }
      }
    }else{
      setSongAudible(handsMoving?curVol:0);
      advanceScore(now, handsMoving);
    }
    scoreTick(dt, conducting, tg, now);
    if(state==="playing" && timeLeft(now)<=0) endGame(false);
  }

  if(!mob && (state!=="playing" || ++renderTick%2===0)) drawField(now);
  if(!mob || ++hudTick%3===0) updateHud(now);
}
function timeLeft(now){ return state==="playing" ? Math.max(0, CONFIG.gameSeconds-(now-playStart)/1000) : CONFIG.gameSeconds; }

/* ---- motion-driven score playback (orchestra follows your tempo) ---- */
function advanceScore(now, moving){
  const dt=lastScoreT?(now-lastScoreT)/1000:0; lastScoreT=now;
  if(!moving) return;                    // stop conducting → music holds
  const prev=scoreBeat;
  scoreBeat += (CONFIG.bpm/60)*curRate*dt;
  if(scoreBeat<=loopBeats){ fireBeats(prev, scoreBeat); }
  else { fireBeats(prev, loopBeats); scoreBeat-=loopBeats; fireBeats(-1e-4, scoreBeat); }
}
function fireBeats(a,b){
  for(const [bt,m,d,ch,prog] of piece.notes){
    if(bt>a && bt<=b) E.playNote(m, curVol, Math.max(0.12,(d||1)*(60/CONFIG.bpm)/Math.max(curRate,0.1)), prog||0, ch||0);
  }
}

/* ---- tempo chart: target rate + dynamic at a music-beat position ---- */
function sectionAt(b){ b=((b%chartLen)+chartLen)%chartLen; let i=0, s0=0;
  while(i<chart.length-1 && b>=s0+chart[i].beats){ s0+=chart[i].beats; i++; }
  return { i, sec:chart[i], into:b-s0, prev:chart[(i+chart.length-1)%chart.length] }; }
function targetAt(b){ const {i,sec,into,prev}=sectionAt(b), chg=prev.rate!==sec.rate && b>=RAMP_BEATS;   // no ramp into the opening
  const k=chg? Math.min(1,into/RAMP_BEATS) : 1;
  return { i, sec, rate:prev.rate+(sec.rate-prev.rate)*k, easing:chg && into<RAMP_BEATS+SETTLE_BEATS }; }
const winScale=tg=>curHall.win*(tg.easing?EASE_WIN:1);
const beatMs=(k=0)=>60000/(CONFIG.bpm*targetAt(chartBeat+k).rate);   // target interval for the k-th upcoming beat
const scoreMult=()=>(1+Math.min(streak,40)/16)*(ko>=FEVER_KO?FEVER_MULT:1);

/* ---- per-beat judgement: each down-stroke vs the marker one target-interval after your last stroke ---- */
function onBeat(now){
  if(state!=="playing") return;
  if(!gridAnchor){ gridAnchor=now; gridMissRun=0; return; }        // first stroke sets the pulse, unjudged
  const T=beatMs(), err=(now-gridAnchor-T)/T, a=Math.abs(err), w=curHall.win;   // no tempo-change easing here: the marker spacing already follows the ramp
  if(err<-0.55) return;                                             // stray extra stroke — ignore
  if(a<PERFECT_WIN*w){ nBeat.perfect++; streak++; score+=300*scoreMult(); ko=E.clamp(ko+1.5,0,100); beatFx={t:now,text:"PERFECT",col:"#5dff5d"}; }
  else if(a<GOOD_WIN*w){ nBeat.good++; streak++; score+=100*scoreMult(); ko=E.clamp(ko+0.5,0,100); beatFx={t:now,text:"GOOD",col:"#ffe24a"}; }
  else beatMiss(err<0?"EARLY":"LATE", now);
  maxStreak=Math.max(maxStreak,streak); gridAnchor=now; gridMissRun=0;
}
function beatMiss(text, now){ nBeat.miss++; streak=0; ko=E.clamp(ko-1.5,0,100); beatFx={t:now,text,col:text==="EARLY"?"#5bb6ff":"#ff5d5d"}; }

/* ---- continuous scoring: hold the charted tempo + dynamics (all time-based, frame-rate independent) ---- */
function scoreTick(dt, conducting, tg, now){
  if(dt<=0) return;
  if(!started){ if(conducting || now-playStart>GRACE_S*1000) started=true; else return; }
  playTime+=dt; expBeats+=dt*CONFIG.bpm*tg.rate/60;
  const w=winScale(tg), d=curRate-tg.rate, a=Math.abs(d), mult=scoreMult();
  const inWin=conducting && a<MATCH_WIN*w, onTempo=conducting && a<JUDGE_WIN*w;
  if(inWin){ tempoCredit+=dt*(onTempo?1:0.6); score+=dt*(onTempo?120:60)*mult;
    ko=E.clamp(ko+(onTempo?9:5)*dt,0,100);
    judge=onTempo ? { text:"ON TEMPO!", cls:"perfect", dev:d }
                  : { text:d<0?"DRAGGING":"RUSHING", cls:d<0?"early":"late", dev:d };
    if(onTempo) onTempoRun+=dt; else onTempoRun=0;  // sustained on-tempo → occasional praise
    if(onTempoRun>=PRAISE_HOLD && now-lastPraise>=PRAISE_COOLDOWN){ showPraise(); lastPraise=now; onTempoRun=0; }
  } else { onTempoRun=0; ko=E.clamp(ko-(conducting?2.5:5)*dt,0,100);
    judge=conducting ? { text: d<0?"DRAGGING":"RUSHING", cls: d<0?"early":"late", dev:d } : { text:"", cls:"", dev:0 }; }
  const band=DYN[tg.sec.dyn];
  dynHit=!!(conducting && band && dynSm>=band[0] && dynSm<=band[1]);
  if(dynHit){ dynOK+=dt; score+=dt*40*mult; }
  if(ko<=0) endGame(true);                           // the orchestra has stopped following you
}
function showPraise(){
  let i; do{ i=Math.floor(Math.random()*PRAISE.length); }while(i===lastPraiseIdx && PRAISE.length>1);
  lastPraiseIdx=i;
  const el=$("praise"); el.textContent=PRAISE[i];
  el.style.animation="none"; void el.offsetWidth; el.style.animation="praisePop 1.4s ease-out forwards";
}

function endGame(koEnd){
  if(hasMusic && !song.paused) song.pause();
  muteSong(); curRate=1; musicPlaying=false; lastVolSent=-1;
  setCameraPreview(false);
  setGameplayCamera(false); setMobileGameplay(false);
  document.body.classList.remove("gameplay");
  state="results"; score=Math.round(score);
  // accuracy = 45% tempo (time on the charted tempo) + 35% beats + 20% dynamics
  const pct=x=>Math.round(100*E.clamp(x,0,1)), judged=nBeat.perfect+nBeat.good+nBeat.miss;
  const tempoAcc=playTime? tempoCredit/playTime : 0, dynAcc=playTime? dynOK/playTime : 0;
  const beatAcc=(nBeat.perfect+0.5*nBeat.good)/Math.max(1, judged, expBeats*0.9);
  const acc=pct(0.45*tempoAcc+0.35*beatAcc+0.20*dynAcc);
  const rank = koEnd ? "D" : (RANK_MIN.find(r=>acc>=r[1])||["D"])[0];   // a KO can't rank above D
  const idx=HALLS.indexOf(curHall), next=HALLS[idx+1], wasLocked=next && hallLocked(idx+1);
  const b=hallBest(curHall), newBest=score>b.score;
  progress.best[curHall.id]={ score:Math.max(score,b.score), rank:rankIdx(rank)>rankIdx(b.rank)?rank:b.rank };
  saveProgress();
  $("resTitle").textContent=koEnd?"CONCERT ABANDONED":"RESULTS";
  $("resScore").textContent=String(score).padStart(7,"0");
  $("resStreak").textContent=maxStreak+" BEATS";
  $("resAcc").textContent=acc+"%";
  $("resBreak").textContent="TEMPO "+pct(tempoAcc)+"% · BEATS "+nBeat.perfect+" PERFECT / "+nBeat.good+" GOOD / "+nBeat.miss+" MISS · DYNAMICS "+pct(dynAcc)+"%";
  $("resRank").textContent=rank;
  $("resNote").textContent= wasLocked && !hallLocked(idx+1) ? "NEW HALL UNLOCKED: "+next.city
    : next && hallLocked(idx+1) ? "RANK "+UNLOCK_RANK+" OR BETTER UNLOCKS "+next.city
    : newBest ? "NEW BEST SCORE!" : "";
  $("results").style.display="flex";
}

/* ===================== field rendering ===================== */
function drawField(now){
  const W=field.width,H=field.height, lite=isMobileDevice();
  fctx.clearRect(0,0,W,H);
  if(lite) drawGridLite(W,H);
  else { drawGrid(W,H); drawHighway(W,H); }
  if(state==="playing"){ if(!lite) drawBeatMarkers(W,H,now); E.drawTrails(fctx, field, now); drawFingertipGlow(W); }
}
// beat markers flow down the highway to the hit line; each sits one target-interval after the one before,
// re-anchored on your last stroke, so a tempo change shows up as the spacing opening or closing ahead of time.
function drawBeatMarkers(W,H,now){
  const cx=W/2, top=H*0.34, bot=H*0.94, P=f=>Math.pow(E.clamp(f,0,1),1.55), yAt=f=>top+(bot-top)*P(f), hwAt=f=>W*(0.02+0.2*P(f));
  const hy=yAt(HIT_F), hhw=hwAt(HIT_F), fxAge=(now-beatFx.t)/600, fx=beatFx.text && fxAge<1;
  fctx.save(); fctx.textAlign="center"; fctx.lineCap="round";
  fctx.strokeStyle=fx?beatFx.col:"rgba(255,255,255,.9)"; fctx.lineWidth=fx?10-5*fxAge:5; fctx.shadowColor=fx?beatFx.col:"#39dfff"; fctx.shadowBlur=18;
  fctx.beginPath(); fctx.moveTo(cx-hhw,hy); fctx.lineTo(cx+hhw,hy); fctx.stroke();
  const kb=Math.floor(chartBeat), T0=beatMs();
  let t= gridAnchor || now-((now-playStart)%T0)-T0;                 // dormant pulse free-runs so you can pick it up
  for(let k=0;k<10;k++){ t+=60000/(CONFIG.bpm*targetAt(kb+k).rate); const tu=t-now; if(tu>LOOK_MS) break; if(tu<-180) continue;
    const f=HIT_F*(1-tu/LOOK_MS), y=yAt(f), hw=hwAt(f)*0.8, a=0.3+0.7*P(f/HIT_F);
    fctx.shadowBlur=10; fctx.shadowColor="#39dfff"; fctx.strokeStyle=`rgba(120,235,255,${a})`; fctx.lineWidth=2+5*P(f);
    fctx.beginPath(); fctx.moveTo(cx-hw,y); fctx.lineTo(cx+hw,y); fctx.stroke();
    const cur=targetAt(kb+k), prv=targetAt(kb+k-1);   // label the marker where the next section starts
    if(k>0 && cur.i!==prv.i){ const up=cur.sec.rate>prv.sec.rate, same=cur.sec.rate===prv.sec.rate;
      fctx.shadowBlur=6; fctx.shadowColor="#000"; fctx.font=`bold ${Math.round(W*(0.011+0.012*P(f)))}px monospace`;
      fctx.fillStyle=same?"#fff":up?"#ff8a5d":"#5bb6ff"; fctx.textAlign="left";
      fctx.fillText((same?"":up?"▲ ACCEL. ":"▼ RIT. ")+"♩="+Math.round(CONFIG.bpm*cur.sec.rate)+"  "+cur.sec.dyn, cx+hw+W*0.012, y+W*0.004); fctx.textAlign="center"; }
  }
  if(fx){ fctx.globalAlpha=1-fxAge; fctx.shadowBlur=8; fctx.shadowColor="#000"; fctx.fillStyle=beatFx.col;
    fctx.font=`bold ${Math.round(W*0.026)}px monospace`; fctx.fillText(beatFx.text, cx, hy-W*0.02-fxAge*W*0.02); }
  fctx.restore();
}
function drawFingertipGlow(W){
  const res=lastResults;
  if(!res?.landmarks?.length) return;
  res.landmarks.forEach(lm=>{
    const tip=lm[8]; if(!tip) return;
    const x=tip.x*field.width, y=tip.y*field.height;
    const g=fctx.createRadialGradient(x,y,0,x,y,W/40);
    g.addColorStop(0,"rgba(255,255,200,0.95)"); g.addColorStop(0.3,"rgba(255,160,0,0.6)"); g.addColorStop(1,"rgba(255,100,0,0)");
    fctx.save(); fctx.globalCompositeOperation="lighter";
    fctx.fillStyle=g; fctx.beginPath(); fctx.arc(x,y,W/40,0,Math.PI*2); fctx.fill();
    fctx.restore();
  });
}
function drawGridLite(W,H){
  const vpx=W/2, top=H*0.34, bot=H*0.94;
  fctx.fillStyle="rgba(0,0,0,.32)"; fctx.beginPath();
  fctx.moveTo(vpx-W*.055,top); fctx.lineTo(vpx+W*.055,top); fctx.lineTo(W*.91,bot); fctx.lineTo(W*.09,bot); fctx.closePath(); fctx.fill();
  fctx.strokeStyle="rgba(255,184,64,.35)"; fctx.lineWidth=1.5;
  fctx.beginPath(); fctx.moveTo(vpx,top); fctx.lineTo(vpx,bot); fctx.stroke();
  fctx.strokeStyle="rgba(255,122,22,.5)"; fctx.lineWidth=2;
  fctx.beginPath(); fctx.moveTo(vpx-W*.055,top); fctx.lineTo(W*.09,bot); fctx.moveTo(vpx+W*.055,top); fctx.lineTo(W*.91,bot); fctx.stroke();
}
function drawGrid(W,H){
  const vpx=W/2, top=H*0.34, bot=H*0.94, g=fctx.createLinearGradient(0,top,0,bot);
  g.addColorStop(0,"rgba(0,0,0,0)"); g.addColorStop(.45,"rgba(0,20,28,.36)"); g.addColorStop(1,"rgba(0,0,0,.46)");
  fctx.fillStyle=g; fctx.beginPath(); fctx.moveTo(vpx-W*.055,top); fctx.lineTo(vpx+W*.055,top); fctx.lineTo(W*.91,bot); fctx.lineTo(W*.09,bot); fctx.closePath(); fctx.fill();
  fctx.save(); fctx.globalCompositeOperation="lighter"; fctx.lineWidth=2;
  for(let i=-7;i<=7;i++){ const fx=vpx+i*(W*0.076), a=i===0?.55:.2;
    fctx.strokeStyle=`rgba(255,184,64,${a})`; fctx.beginPath(); fctx.moveTo(vpx+(fx-vpx)*0.11, top); fctx.lineTo(fx, bot); fctx.stroke(); }
  for(let r=0;r<=9;r++){ const f=r/9, y=top+(bot-top)*(f*f), spread=W*0.49*(0.07+0.93*(f*f)), a=.08+.2*f;
    fctx.strokeStyle=`rgba(255,198,80,${a})`; fctx.beginPath(); fctx.moveTo(vpx-spread,y); fctx.lineTo(vpx+spread,y); fctx.stroke(); }
  fctx.strokeStyle="rgba(255,122,22,.62)"; fctx.lineWidth=3;
  fctx.beginPath(); fctx.moveTo(vpx-W*.055,top); fctx.lineTo(W*.09,bot); fctx.moveTo(vpx+W*.055,top); fctx.lineTo(W*.91,bot); fctx.stroke();
  fctx.restore();
}
// push current audio level (RMS) into a scrolling history — throttled on mobile
let levelTick=0;
function pushLevel(){
  const mob=isMobileDevice();
  if(mob && ++levelTick%3) return;
  const an=E.getAnalyser();
  let lvl=0;
  if(an){ const n=an.fftSize, b=new Uint8Array(n); an.getByteTimeDomainData(b);
    let s=0; for(let i=0;i<n;i++){ const d=(b[i]-128)/128; s+=d*d; }
    lvl=E.clamp(Math.sqrt(s/n)*3.2,0,1);
    const N=mob?48:96; waveFrame.length=N;
    for(let i=0;i<N;i++){ const ix=Math.floor(i*(n-1)/(N-1)), d=(b[ix]-128)/128;
      waveFrame[i]=E.clamp(d*1.55,-1,1); }
  }else{
    if(waveFrame.length){ for(let i=0;i<waveFrame.length;i++) waveFrame[i]*=.88; }
  }
  levelHist.push(lvl); while(levelHist.length>(mob?48:72)) levelHist.shift();
}
function drawHighway(W,H){ if(!isMobileDevice()){ pushLevel(); drawLiveHighway(W,H); } }
// mirrored waveform highway flowing toward the conductor
function drawLiveHighway(W,H){
  const L=waveFrame.length||levelHist.length; if(L<2) return;
  const mob=isMobileDevice(), cx=W/2, top=H*0.34, bot=H*0.94;
  const grad=fctx.createLinearGradient(cx,top,cx,bot);
  grad.addColorStop(0,"rgba(255,238,130,.05)"); grad.addColorStop(.35,"rgba(255,130,24,.22)"); grad.addColorStop(1,"rgba(255,220,84,.05)");
  fctx.save(); fctx.globalCompositeOperation="lighter"; fctx.fillStyle=grad;
  fctx.beginPath(); fctx.moveTo(cx-W*.015,top); fctx.lineTo(cx+W*.015,top); fctx.lineTo(cx+W*.13,bot); fctx.lineTo(cx-W*.13,bot); fctx.closePath(); fctx.fill();
  const left=[], right=[], rms=levelHist[levelHist.length-1]||0, step=mob?2:1;
  for(let i=0;i<L;i+=step){
    const f=i/(L-1), p=Math.pow(f,1.55), y=top+(bot-top)*p, hw=W*(0.015+0.17*p);
    const d=waveFrame.length?waveFrame[i]:((levelHist[L-1-i]||0)*2-1), prev=waveFrame.length?(waveFrame[Math.max(0,i-1)]||d):d, next=waveFrame.length?(waveFrame[Math.min(L-1,i+1)]||d):d;
    const sample=(d+prev+next)/3, lvl=E.clamp(Math.abs(sample)*1.12+rms*.16,0,1), off=hw*(0.08+0.92*lvl);
    left.push([cx-off,y]); right.push([cx+off,y]);
    const a=(0.16+0.72*lvl)*(0.35+0.65*f), lw=1+5.8*f;
    if(mob){
      fctx.strokeStyle=`rgba(255,170,24,${a})`; fctx.lineWidth=lw;
      fctx.beginPath(); fctx.moveTo(cx-off,y); fctx.lineTo(cx+off,y); fctx.stroke();
    }else{
      fctx.strokeStyle=`rgba(255,82,10,${a*.35})`; fctx.lineWidth=lw*3.8; fctx.beginPath(); fctx.moveTo(cx-off,y); fctx.lineTo(cx+off,y); fctx.stroke();
      fctx.strokeStyle=`rgba(255,170,24,${a})`; fctx.lineWidth=lw; fctx.beginPath(); fctx.moveTo(cx-off,y); fctx.lineTo(cx+off,y); fctx.stroke();
      fctx.strokeStyle=`rgba(255,252,158,${Math.min(1,a+.16)})`; fctx.lineWidth=Math.max(1,lw*.28); fctx.beginPath(); fctx.moveTo(cx-off*.72,y); fctx.lineTo(cx+off*.72,y); fctx.stroke();
      if(lvl>.28 && i%3===0){ fctx.fillStyle=`rgba(255,224,90,${.18+.45*lvl})`; fctx.fillRect(cx-off-1,y-1,2,2); fctx.fillRect(cx+off-1,y-1,2,2); }
    }
  }
  if(!mob){
    for(const pts of [left,right]){ fctx.strokeStyle="rgba(255,92,10,0.55)"; fctx.lineWidth=8; fctx.beginPath();
      pts.forEach((p,i)=> i?fctx.lineTo(p[0],p[1]):fctx.moveTo(p[0],p[1])); fctx.stroke();
      fctx.strokeStyle="rgba(255,218,80,0.92)"; fctx.lineWidth=2.2; fctx.beginPath();
      pts.forEach((p,i)=> i?fctx.lineTo(p[0],p[1]):fctx.moveTo(p[0],p[1])); fctx.stroke(); }
  }
  fctx.strokeStyle=mob?"rgba(255,212,64,.85)":"rgba(255,84,12,.45)"; fctx.lineWidth=mob?4:18;
  fctx.beginPath(); fctx.moveTo(cx,top); fctx.lineTo(cx,bot); fctx.stroke();
  if(!mob){ fctx.strokeStyle="rgba(255,212,64,.9)"; fctx.lineWidth=5; fctx.beginPath(); fctx.moveTo(cx,top); fctx.lineTo(cx,bot); fctx.stroke();
    fctx.strokeStyle="rgba(255,255,208,1)"; fctx.lineWidth=1.4; fctx.beginPath(); fctx.moveTo(cx,top); fctx.lineTo(cx,bot); fctx.stroke(); }
  fctx.restore();
}

/* ===================== HUD ===================== */
function updateHud(now){
  $("score1p").textContent=String(Math.round(score)).padStart(7,"0");
  $("hiScore").textContent=String(Math.max(hallBest(curHall).score, Math.round(score))).padStart(7,"0");
  $("koFill").style.width=ko+"%"; $("kobar").classList.toggle("fever", state==="playing" && ko>=FEVER_KO);
  $("koTimer").textContent=String(Math.ceil(timeLeft(now))).padStart(2,"0");
  $("streakVal").textContent=String(Math.min(999,streak)).padStart(3,"0");
  $("multVal").textContent="×"+scoreMult().toFixed(1);
  const tg=targetAt(chartBeat), tgtBpm=Math.round(CONFIG.bpm*tg.rate), band=DYN[tg.sec.dyn], vp=v=>(v-0.2)/0.8*84+8;   // bar spans 8%..92% of #dyn
  $("tempoVal").textContent="♩ = "+tgtBpm;
  const dz=$("dynZone"); dz.style.bottom=vp(band[0])+"%"; dz.style.height=(vp(band[1])-vp(band[0]))+"%"; dz.textContent=tg.sec.dyn;
  dz.classList.toggle("ok", state==="playing" && dynHit);
  const ub=Math.round(E.getUserBPM());
  let bv="-- BPM";
  if(state==="playing") bv="YOU "+(ub||"--")+" / TGT "+tgtBpm;
  $("bpmVal").textContent=bv;
  $("dynArrow").style.bottom=E.clamp(vp(dynSm),8,92)+"%";   // smoothed hand height — the value the zone is judged on
  // continuous tempo feedback
  const jt=$("judgeText"); jt.textContent=state==="playing"?judge.text:""; jt.className="judge "+(state==="playing"?judge.cls:"");
  const pos=E.clamp(50 + (judge.dev/0.3)*50, 0, 100);   // rate−target in [−0.3,0.3] → 0..100
  $("needle").style.left=(state==="playing"?pos:50)+"%";
  const cl=$("countLayer");
  if(state==="countdown"){ const s=Math.ceil((countdownEnd-now)/1000); cl.textContent=s>0?String(s):"GO!"; }
  else if(cl.textContent) cl.textContent="";
}
function setStatus(t){ const e=$("loadStatus"); if(e) e.textContent=t; }
