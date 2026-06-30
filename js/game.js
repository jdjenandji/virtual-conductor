/* ===================================================================
   game.js — Virtual Conductor: gameplay screen.
   Beat mode (prototype): your conducting beat rate → music tempo (yourBPM/refBPM),
   hand height → volume. Scored on holding the natural tempo (1×).
   =================================================================== */
import * as E from "./engine.js?v=69";

/* ---- configuration (parameterized; menus will set these later) ---- */
const CONFIG = {
  stage: "VIENNA — GROSSER MUSIKVEREINSSAAL",
  conductor: "KARAJAN",
  bpm: 120,                 // TARGET tempo; bundled MP3 analyzes as a stable ~120 BPM reference
  gameSeconds: 99,
  assets:{ backdrop:"assets/backdrop.png", music:"assets/music.mp3", piece:"assets/piece.mid", intro:"assets/intro.mp4" },
};
const $ = id => document.getElementById(id);

/* ===================== Menu data (halls + conductors) =====================
   Selection overwrites CONFIG before a round. Every image is optional — a
   missing file falls back to a drawn/CSS placeholder (see buildMenus onerror).
   `id` = lowercase key used for asset paths (assets/halls/<id>.png, etc.). */
const HALLS = [
  { id:"vienna",   city:"VIENNA",    hallName:"Grosser Musikvereinssaal", country:"Vienna, Austria", x:51, y:38, fx:3.0, fy:1.45, lx:3.0, ly:3.15, backdrop:"assets/backdrop.png" },
  { id:"berlin",   city:"BERLIN",    hallName:"Philharmonie",             country:"Berlin, Germany", x:50, y:31, fx:-1.45,fy:-.1, lx:-1.45,ly:1.8, locked:true, backdrop:"assets/halls/berlin.png" },
  { id:"newyork",  city:"NEW YORK",  hallName:"Carnegie Hall",            country:"New York, USA",   x:27, y:39, fx:1.0, fy:1.25, lx:1.0, ly:2.95, locked:true, backdrop:"assets/halls/newyork.png" },
  { id:"montreal", city:"MONTREAL",  hallName:"Maison Symphonique",       country:"Montreal, Canada",x:26, y:31, fx:-.9, fy:-.15,lx:-.9, ly:1.75, locked:true, backdrop:"assets/halls/montreal.png" },
  { id:"lahti",    city:"LAHTI",     hallName:"Sibelius Hall",            country:"Lahti, Finland",  x:54, y:26, fx:1.1, fy:-.45,lx:1.1, ly:1.25, locked:true, backdrop:"assets/halls/lahti.png" },
  { id:"tokyo",    city:"TOKYO",     hallName:"Suntory Hall",             country:"Tokyo, Japan",    x:86, y:39, fx:.85, fy:-.1, lx:.85, ly:1.75, locked:true, backdrop:"assets/halls/tokyo.png" },
];
// interior = preview image (reuse the backdrop); music/piece optional per hall
// (assets/halls/<id>.mp3 / .mid) — falls back to the shared track + synth score.
for(const h of HALLS){ h.interior=h.backdrop; h.flagImg="assets/flags/"+h.id+".png";
  h.music="assets/halls/"+h.id+".mp3"; h.piece="assets/halls/"+h.id+".mid"; }
HALLS[0].music="assets/music.mp3";   // Vienna ships the bundled track
HALLS[0].interior="assets/halls/vienna.png";  // map preview uses the hall photo; gameplay keeps backdrop.png

const CONDUCTORS = [   // cosmetic only — name + portrait, no gameplay effect
  { id:"karajan",   name:"KARAJAN",   born:["5 April 1908","Salzburg, Austria"], orchestra:"Berlin Philharmonic", style:"Burnished, architectural, high-gloss intensity." },
  { id:"bernstein", name:"BERNSTEIN", born:["25 August 1918","Lawrence, USA"], orchestra:"New York Philharmonic", style:"Explosive theatrical energy and elastic pulse." },
  { id:"rattle",    name:"RATTLE",    born:["19 January 1955","Liverpool, England"], orchestra:"London Symphony Orchestra", style:"Clear textures, vivid color, modern precision." },
  { id:"dutoit",    name:"DUTOIT",    born:["7 October 1936","Lausanne, Switzerland"], orchestra:"Orchestre symphonique de Montréal", style:"Luminous orchestral colour, razor-clean precision." },
  { id:"ozawa",     name:"OZAWA",     born:["1 September 1935","Shenyang, China"], orchestra:"Boston Symphony Orchestra", style:"Fluid gesture, bright sonority, athletic drive." },
  { id:"abbado",    name:"ABBADO",    born:["26 June 1933","Milan, Italy"], orchestra:"Lucerne Festival Orchestra", style:"Transparent phrasing, chamber-like balance, lyric sweep." },
];
for(const c of CONDUCTORS){ c.portrait="assets/conductors/"+c.id+".png"; c.hero="assets/conductors/"+c.id+"-hero.png"; }
const SHARED_MUSIC="assets/music.mp3", SHARED_PIECE="assets/piece.mid";
let selHall=0, selCond=0;   // menu cursor positions

/* ---- tuning ---- */
const RATE_MIN=0.84, RATE_MAX=1.22;
const RATE_EASE=0.15, VOL_ATTACK=0.4, VOL_RELEASE=0.35;
const RATE_CHG_MIN=0.012, VOL_CHG_MIN=0.02;
const MATCH_WIN=0.20, JUDGE_WIN=0.06;
const BEAT_AMP=0.04, BEAT_BUF=3;
const HAND_MOTION_MIN=0.045, MOTION_TEMPO_SCALE=0.55, GYRO_ACTIVE_MIN=0.9;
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
const pins=$("pins"), condGrid=$("condGrid"), hallGrid=$("hallGrid");
let hasMusic=false, levelHist=[], waveFrame=[];

/* ---- state ---- */
let state="intro";                // intro | title | stageselect | conductorselect | instructions | loading | countdown | playing | results
let introDone=false;
let cameraReady=false, cameraStarting=null, trackingReady=false, trackingStarting=null;
let piece=BUILTIN, loopBeats=16;
let curRate=1, curVol=0.8, volTarget=0.8, scoreBeat=-1e-4, lastScoreT=0, lastFrameT=0;
let score=0, combo=0, ko=60, hi=+(localStorage.getItem("vc.hi")||0);
let onTempoTotal=0, playTime=0, playStart=0, countdownEnd=0;
let judge={text:"",cls:"",dev:0};
let onTempoRun=0, lastPraise=-9999, lastPraiseIdx=-1;
let musicPlaying=false, lastVolSent=-1, hudTick=0, renderTick=0;

/* ===================== boot ===================== */
const MENU_STATES=new Set(["intro","title","stageselect","conductorselect","instructions"]);
const SCREENS=["introScreen","titleScreen","stageSelect","conductorSelect","instructions","loadScreen","results"];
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
function gyroGameplay(){ return E.isIOSDevice() && E.isMotionGranted(); }
function loadBackdrop(){ back.style.display=""; back.onerror=()=>{ back.style.display="none"; }; back.src=CONFIG.assets.backdrop; }

/* ===================== Menus (title / conductor / stage select) ===================== */
function showScreen(name){ for(const s of SCREENS){ const el=$(s); if(el) el.style.display=(s===name)?"":"none"; } }
function isMobileDevice(){ return navigator.userAgentData?.mobile===true || /Android|iPhone|iPad|iPod|IEMobile|Opera Mini/i.test(navigator.userAgent) || (navigator.platform==="MacIntel" && navigator.maxTouchPoints>1); }
function startIntro(){
  state="intro";
  showScreen("introScreen");
  if(!introVideo){ introDone=true; goConductorSelect(); return; }
  introDone=false;
  if(playIntroBtn) playIntroBtn.style.display="";
  $("skipIntroBtn").style.display="none";
  introVideo.src=CONFIG.assets.intro; introVideo.currentTime=0; introVideo.muted=false; introVideo.volume=1;
  introVideo.onended=finishIntro; introVideo.onerror=()=>{ introDone=true; goConductorSelect(); };
  const p=introVideo.play(); if(p && p.then) p.then(()=>{ if(playIntroBtn) playIntroBtn.style.display="none"; $("skipIntroBtn").style.display=""; }).catch(()=>{});
}
function playIntro(){
  if(state!=="intro" || !introVideo) return;
  if(introDone){ goConductorSelect(); return; }
  introVideo.muted=false; introVideo.volume=1;
  const p=introVideo.play(); if(p && p.then) p.then(()=>{ if(playIntroBtn) playIntroBtn.style.display="none"; $("skipIntroBtn").style.display=""; }).catch(()=>{});
}
function finishIntro(){
  if(state!=="intro") return;
  introDone=true;
  if(playIntroBtn) playIntroBtn.style.display="";
  $("skipIntroBtn").style.display="none";
}
function skipIntro(){
  if(state!=="intro") return;
  if(introVideo) introVideo.pause();
  introDone=true;
  goConductorSelect();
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
  setImg($("mapImg"), "assets/world-map-dots.png");
  // world-map pins
  pins.innerHTML=HALLS.map((h,i)=>
    `<button class="pin${h.locked?' locked':''}" data-i="${i}" aria-disabled="${h.locked?'true':'false'}" title="${h.locked?'Locked':'Select '+h.city}" style="left:${h.x}%;top:${h.y}%;--fx:${h.fx||0}vw;--fy:${h.fy||0}vw"><span class="flag flag-${h.id}"></span><span class="nm">${h.city}</span></button>`).join("");
  pins.querySelectorAll(".pin").forEach(p=>{ const i=+p.dataset.i;
    p.onmouseenter=()=>{ selHall=i; refreshStageSel(); };
    p.onclick=()=>{ selHall=i; refreshStageSel();
      if(isMobileDevice()) return;
      if(HALLS[i].locked) return;
      if(applySelection()) goInstructions(); }; });
  if(hallGrid){
    hallGrid.innerHTML=HALLS.map((h,i)=>
      `<button class="hallCard${h.locked?' locked':''}" data-i="${i}" aria-disabled="${h.locked?'true':'false'}"><span class="hthumb"><span class="initials">${h.city[0]}</span><img alt=""><span class="previewLock" aria-hidden="true">LOCKED</span></span><span class="hname">${h.city}</span><span class="hsub">${h.hallName}</span></button>`).join("");
    hallGrid.querySelectorAll(".hallCard").forEach(card=>{ const i=+card.dataset.i;
      setImg(card.querySelector("img"), HALLS[i].interior);
      card.onclick=()=>{ selHall=i; refreshStageSel(); }; });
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
  pins.querySelectorAll(".pin").forEach((p,i)=>p.classList.toggle("sel", i===selHall));
  if(hallGrid) hallGrid.querySelectorAll(".hallCard").forEach((c,i)=>c.classList.toggle("sel", i===selHall));
  $("hallPreview").classList.toggle("locked", !!h.locked);
  $("hpCityName").textContent=h.city; $("hpHall").textContent=h.hallName; $("hpCountry").textContent=h.country;
  $("hpInit").textContent=h.city[0]; setImg($("hpInterior"), h.interior);
  const selBtn=$("stageSelectBtn");
  if(selBtn){ selBtn.disabled=!!h.locked; selBtn.textContent=h.locked?"LOCKED":"SELECT"; }
}
function stepHall(dir){ selHall=(selHall+dir+HALLS.length)%HALLS.length; refreshStageSel(); }
function refreshCondSel(){
  const c=CONDUCTORS[selCond], h=HALLS[selHall];
  condGrid.querySelectorAll(".condCard").forEach((el,i)=>el.classList.toggle("sel", i===selCond));
  $("csName").textContent=c.name; $("csInitials").textContent=c.name[0]; setImg($("csPortraitImg"), c.hero, c.portrait);
  $("csBornDate").textContent=c.born[0]; $("csBornPlace").textContent=c.born[1]; $("csOrchestra").textContent=c.orchestra; $("csStyle").textContent=c.style;
  $("csHallName").textContent=h.city+" — "+h.hallName; $("csHallInit").textContent=h.city[0]; setImg($("csHallImg"), h.interior);
}
function setCameraPreview(on){ $("stage").classList.toggle("cameraLive", !!on); if(!on) pctx.clearRect(0,0,preview.width,preview.height); }
function setGameplayCamera(on){ $("stage").classList.toggle("gameplayCamera", !!on);
  if(on && video.srcObject){
    if(gameCamera.srcObject!==video.srcObject) gameCamera.srcObject=video.srcObject;
    video.pause();
    gameCamera.play().catch(()=>{});
  }else{
    gameCamera.pause();
    if(video.srcObject && state==="instructions") video.play().catch(()=>{});
  } }
function goTitle(){ E.stopMotionConducting(); setCameraPreview(false); setGameplayCamera(false); document.body.classList.remove("gyroPlay"); state="title"; showScreen("titleScreen"); }
function goStageSelect(){ E.stopMotionConducting(); setCameraPreview(false); setGameplayCamera(false); document.body.classList.remove("gyroPlay"); state="stageselect"; refreshStageSel(); showScreen("stageSelect"); }
function goConductorSelect(){ E.stopMotionConducting(); setCameraPreview(false); setGameplayCamera(false); document.body.classList.remove("gyroPlay"); state="conductorselect"; refreshCondSel(); showScreen("conductorSelect"); }
function goInstructions(){ state="instructions"; refreshInstructions(); E.resetTrails(); showScreen("instructions");
  muteSong(); if(!pendingMusicLoad) pendingMusicLoad=preloadMusic();
  if(gyroGameplay() || (E.isIOSDevice() && E.motionAvailable())) return;
  setCameraPreview(true);
  ensureCamera().then(ensureTracking).catch(e=>{ $("instCamera").textContent="CAMERA/TRAIL ERROR: "+e.message; }); }
function refreshInstructions(){
  const prev=document.querySelector(".instPreview");
  if(E.isIOSDevice() && E.motionAvailable()){
    $("instCamera").textContent="HOLD YOUR PHONE LIKE A BATON — flick your wrist on each beat. Raise the phone higher for louder dynamics.";
    if(prev) prev.style.display="none";
  }else{
    $("instCamera").textContent="CENTER YOURSELF AND KEEP BOTH HANDS IN THE CAMERA VIEW";
    if(prev) prev.style.display="";
    setCameraPreview(true);
  }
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
  if(h.locked) return false;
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
  if(state==="title"){ if(e.key==="Enter"||e.key===" ") goConductorSelect(); return; }
  if(state==="stageselect"){
    if(e.key==="ArrowRight"||e.key==="ArrowDown") stepHall(1);
    else if(e.key==="ArrowLeft"||e.key==="ArrowUp") stepHall(-1);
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
  if(state!=="instructions" && state!=="results") return;
  unlockGameplayAudio();
  setCameraPreview(false);
  const gyro=E.isIOSDevice() && E.motionAvailable();
  state="loading"; showScreen("loadScreen"); setStatus(gyro?"Preparing motion sensors…":"Loading model…");
  let musicLoad;
  try{
    const audioReady=E.resume(); musicLoad=pendingMusicLoad;
    await audioReady;
    if(gyro){
      if(!E.isMotionGranted()) throw new Error("Motion access denied — allow Motion & Orientation in Safari settings, then retry.");
      E.resetMotionConducting(); E.startMotionConducting();
    }else await ensureCamera(), await ensureTracking();
  }
  catch(e){ E.stopMotionConducting(); song.pause(); pendingMusicLoad=null; state="instructions"; showScreen("instructions"); refreshInstructions();
    if(!gyro) setCameraPreview(cameraReady); $("instCamera").textContent=(gyro?"MOTION ERROR: ":"CAMERA/MODEL ERROR: ")+e.message; return; }
  // prefer a dropped MP3 (Recording mode); else fall back to the synth score
  hasMusic=await musicLoad;
  pendingMusicLoad=null;
  console.log("[VC] music load:", hasMusic, "readyState", song.readyState, "src", song.currentSrc);
  if(hasMusic){ song.currentTime=0; song.pause(); muteSong(); }
  else song.pause();
  if(!hasMusic){ await loadPiece(); loopBeats=Math.max(1, Math.round(piece.lenBeats)); }
  console.log("[VC] mode:", hasMusic?"RECORDING (music.mp3)":"SYNTH (fallback)");
  score=0; combo=0; ko=60; onTempoTotal=0; playTime=0; curRate=1; curVol=0.8; volTarget=0.8;
  scoreBeat=-1e-4; judge={text:"",cls:"",dev:0};
  onTempoRun=0; lastPraise=-9999; $("praise").style.animation="none"; $("praise").textContent="";
  E.resetBeats(); E.resetTrails(); E.resetMotion(); E.resetDetectThrottle();
  if(gyro) E.resetMotionConducting();
  musicPlaying=false; lastVolSent=-1; curRate=1;
  setStatus(""); showScreen(null);
  if(!gyro) setGameplayCamera(true);
  else{ setGameplayCamera(false); document.body.classList.add("gyroPlay"); }
  state="countdown"; countdownEnd=performance.now()+3000;
}
async function loadPiece(){
  piece=BUILTIN;
  try{ const r=await fetch(CONFIG.assets.piece); if(r.ok){ piece=E.parseMidi(await r.arrayBuffer()); } }catch(e){}
}
function tryLoadMusic(){
  return new Promise(res=>{
    let done=false;
    const finish=ok=>{ if(done) return; done=true; res(!!ok); };
    song.src=CONFIG.assets.music;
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
  return tryLoadMusic();
}
function unlockGameplayAudio(){
  E.ensureAudio(); E.unlockSession(); E.resume();
  try{ E.connectMedia(song); }catch(e){ console.warn("[VC] connectMedia failed:", e.message); }
  muteSong();
  if(E.isIOSDevice() && E.motionAvailable()) E.requestMotionPermission();
  if(!pendingMusicLoad) pendingMusicLoad=preloadMusic();
  // iOS: silent unlock during the user gesture (muted play → pause)
  if(song.readyState>=2 && song.paused){
    const wasMuted=song.muted; song.muted=true;
    const p=song.play();
    if(p&&p.then) p.then(()=>{ song.pause(); song.currentTime=0; song.muted=wasMuted; muteSong(); }).catch(()=>{ song.muted=wasMuted; });
  }
}
function drawInstructionPreview(now){
  if(gyroGameplay() || (E.isIOSDevice() && E.motionAvailable())) return;
  pctx.clearRect(0,0,preview.width,preview.height);
  if(!cameraReady || !trackingReady) return;
  const results=E.detect(video, now, detectInterval());
  E.updateTrails(results, now);
  if(!isMobileDevice() || ++renderTick%2===0) E.drawTrails(pctx, preview, now);
}

/* ===================== main loop ===================== */
function loop(){
  requestAnimationFrame(loop);
  const now=performance.now();
  const dt=lastFrameT? Math.min(0.1,(now-lastFrameT)/1000) : 0; lastFrameT=now;
  const mob=isMobileDevice(), gyro=gyroGameplay();
  if(MENU_STATES.has(state)){ muteSong(); if(!mob || ++renderTick%2===0) fctx.clearRect(0,0,field.width,field.height);
    if(state==="instructions") drawInstructionPreview(now);
    document.body.classList.remove("gameplay","gyroPlay"); return; }
  let results=null;
  if(!gyro){ const trackVid=trackingVideo(); results=E.detect(trackVid, now, detectInterval()); }

  if(state==="loading" || state==="countdown"){
    if(hasMusic && !song.paused){ song.pause(); musicPlaying=false; }
    muteSong();
  }

  if(state==="countdown" && now>=countdownEnd){
    state="playing"; playStart=now; lastScoreT=now; document.body.classList.add("gameplay");
    curVol=0; volTarget=0.8; muteSong(); musicPlaying=false; lastVolSent=-1;
  }

  if(state==="playing"){
    let handsMoving, motion, bs, hh;
    if(gyro){
      ({moving:handsMoving, motion}=E.motionIsActive(now, GYRO_ACTIVE_MIN));
      bs=E.motionBeatState(); hh=E.motionHandHeight();
    }else{
      const motionThr=mob?HAND_MOTION_MIN:E.MOTION_MIN;
      ({moving:handsMoving, motion}=E.handsAreMoving(results, now, motionThr));
      E.detectBeats(results, now);
      bs=E.beatState(); hh=E.handHeight(results);
    }
    const motionThr=gyro?GYRO_ACTIVE_MIN:(mob?HAND_MOTION_MIN:E.MOTION_MIN);
    const med = bs.bpm ? 60000/bs.bpm : 600;
    const beatTimeout = Math.max(1500, 2.2*med);
    const recentBeat = bs.last && (now-bs.last)<beatTimeout;
    const conducting = bs.n>=1 && recentBeat;
    const motionRate = handsMoving ? E.clamp(1+(motion-motionThr)*MOTION_TEMPO_SCALE, RATE_MIN, RATE_MAX) : 1;
    const targetRate = conducting && bs.bpm ? E.clamp(bs.bpm/CONFIG.bpm, RATE_MIN, RATE_MAX)
      : handsMoving ? motionRate : 1;
    curRate += (targetRate-curRate)*RATE_EASE;
    if(hh.present) volTarget=E.clamp(0.2+0.8*hh.height,0.2,1);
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
    scoreTick(dt, conducting);
    if(timeLeft(now)<=0) endGame();
  }

  if(!gyro && results) E.updateTrails(results, now);
  if(!mob || state!=="playing" || ++renderTick%2===0) drawField(now, gyro);
  if(++hudTick&1 || !mob) updateHud(now);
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

/* ---- tempo-matching scoring (target = natural 1×) ---- */
function scoreTick(dt, moving){
  if(dt<=0) return;
  playTime+=dt;
  const d=curRate-1;                                // target = natural 1× (DRAGGING <1, RUSHING >1)
  const scoring = moving && Math.abs(d)<MATCH_WIN;
  const onTempo = moving && Math.abs(d)<JUDGE_WIN;
  if(scoring){ onTempoTotal+=dt; combo++; score+=Math.round(dt*150*(1+Math.min(combo,400)/120));
    ko=E.clamp(ko+10*dt,0,100);
    judge=onTempo ? { text:"ON TEMPO!", cls:"perfect", dev:d }
                  : { text:d<0?"DRAGGING":"RUSHING", cls:d<0?"early":"late", dev:d };
    if(onTempo) onTempoRun+=dt; else onTempoRun=0;  // sustained on-tempo → occasional praise
    const now=performance.now();
    if(onTempoRun>=PRAISE_HOLD && now-lastPraise>=PRAISE_COOLDOWN){ showPraise(); lastPraise=now; onTempoRun=0; }
  } else { combo=0; onTempoRun=0; ko=E.clamp(ko-8*dt,0,100);
    if(!moving) judge={ text:"", cls:"", dev:0 };
    else judge={ text: d<0?"DRAGGING":"RUSHING", cls: d<0?"early":"late", dev:d }; }
}
function showPraise(){
  let i; do{ i=Math.floor(Math.random()*PRAISE.length); }while(i===lastPraiseIdx && PRAISE.length>1);
  lastPraiseIdx=i;
  const el=$("praise"); el.textContent=PRAISE[i];
  el.style.animation="none"; void el.offsetWidth; el.style.animation="praisePop 1.4s ease-out forwards";
}

function endGame(){
  if(hasMusic && !song.paused) song.pause();
  E.stopMotionConducting();
  muteSong(); curRate=1; musicPlaying=false; lastVolSent=-1;
  document.body.classList.remove("gyroPlay");
  setCameraPreview(false);
  setGameplayCamera(false);
  document.body.classList.remove("gameplay");
  state="results";
  if(score>hi){ hi=score; localStorage.setItem("vc.hi", String(hi)); }
  const acc = playTime? Math.round(100*onTempoTotal/playTime) : 0;
  const rank = acc>=90?"S": acc>=75?"A": acc>=60?"B": acc>=40?"C":"D";
  $("resScore").textContent=String(score).padStart(7,"0");
  $("resStreak").textContent=Math.round(onTempoTotal)+"s";
  $("resAcc").textContent=acc+"%";
  $("resRank").textContent=rank;
  $("results").style.display="flex";
}

/* ===================== field rendering ===================== */
function drawField(now, gyro){
  const W=field.width,H=field.height;
  fctx.clearRect(0,0,W,H);
  if(gyro){ drawGyroField(W,H,now); return; }
  const lite=isMobileDevice();
  if(lite){ drawGridLite(W,H); }
  else { drawGrid(W,H); drawHighway(W,H); }
  E.drawTrails(fctx, field, now);
}
function drawGyroField(W,H,now){
  drawGridLite(W,H);
  const flash=E.getMotionBeatFlash(), cx=W/2, top=H*0.34, bot=H*0.94;
  if(flash && now-flash<180){
    const a=1-(now-flash)/180;
    fctx.strokeStyle=`rgba(255,230,120,${a*.95})`; fctx.lineWidth=3+6*a;
    fctx.beginPath(); fctx.moveTo(cx,top); fctx.lineTo(cx,bot); fctx.stroke();
  }
  const lvl=E.clamp((curVol-0.2)/0.8,0,1);
  const y=bot-(bot-top)*lvl*0.85;
  fctx.fillStyle="rgba(255,200,60,.75)"; fctx.beginPath(); fctx.arc(cx,y,6+lvl*8,0,Math.PI*2); fctx.fill();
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
  $("score1p").textContent=String(score).padStart(7,"0");
  $("hiScore").textContent=String(hi).padStart(7,"0");
  $("koFill").style.width=ko+"%";
  $("koTimer").textContent=String(Math.ceil(timeLeft(now))).padStart(2,"0");
  $("streakVal").textContent=String(Math.min(999,combo)).padStart(3,"0");
  $("tempoVal").textContent="♩ = "+CONFIG.bpm;
  const ub=Math.round(gyroGameplay()?E.getUserBPMFromMotion():E.getUserBPM());
  let bv="-- BPM";
  if(state==="playing") bv="YOU "+(ub||"--")+" / TGT "+CONFIG.bpm;
  $("bpmVal").textContent=bv;
  const volPct=Math.round((curVol-0.2)/0.8*100);
  $("dynArrow").style.bottom=E.clamp(volPct,0,100)+"%";
  // continuous tempo feedback
  const jt=$("judgeText"); jt.textContent=state==="playing"?judge.text:""; jt.className="judge "+(state==="playing"?judge.cls:"");
  const pos=E.clamp(50 + (judge.dev/0.5)*50, 0, 100);   // rate−1 in [−0.5,0.5] → 0..100
  $("needle").style.left=(state==="playing"?pos:50)+"%";
  const cl=$("countLayer");
  if(state==="countdown"){ const s=Math.ceil((countdownEnd-now)/1000); cl.textContent=s>0?String(s):"GO!"; }
  else if(cl.textContent) cl.textContent="";
}
function setStatus(t){ const e=$("loadStatus"); if(e) e.textContent=t; }
