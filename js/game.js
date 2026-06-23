/* ===================================================================
   game.js — Virtual Conductor: gameplay screen.
   Beat mode (prototype): your conducting beat rate → music tempo (yourBPM/refBPM),
   hand height → volume. Scored on holding the natural tempo (1×).
   =================================================================== */
import * as E from "./engine.js?v=13";

/* ---- configuration (parameterized; menus will set these later) ---- */
const CONFIG = {
  stage: "VIENNA — GROSSER MUSIKVEREINSSAAL",
  conductor: "KARAJAN",
  bpm: 120,                 // TARGET tempo you try to hold (rate 1.0 = on target)
  gameSeconds: 99,
  assets:{ backdrop:"assets/backdrop.png", music:"assets/music.mp3", piece:"assets/piece.mid" },
};
const $ = id => document.getElementById(id);

/* ---- tuning ---- */
const RATE_MIN=0.77, RATE_MAX=1.30; // Beat mode: playbackRate = yourBPM / refBPM, clamped here
const RATE_EASE=0.05, VOL_EASE=0.12, STOP_RATE=0.6;
const MATCH_WIN=0.25;               // on-tempo window around 1×
const BEAT_AMP=0.04, BEAT_BUF=1;    // beat sensitivity + tempo smoothing (intervals averaged)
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
const video=$("video"), field=$("field"), fctx=field.getContext("2d"), back=$("backdrop"), song=$("song");
let hasMusic=false, levelHist=[];

/* ---- state ---- */
let state="idle";                 // idle | countdown | playing | results
let piece=BUILTIN, loopBeats=16;
let curRate=1, curVol=0.8, volTarget=0.8, scoreBeat=-1e-4, lastScoreT=0, lastFrameT=0;
let score=0, combo=0, ko=60, hi=+(localStorage.getItem("vc.hi")||0);
let onTempoTotal=0, playTime=0, playStart=0, countdownEnd=0;
let judge={text:"",cls:"",dev:0};
let onTempoRun=0, lastPraise=-9999, lastPraiseIdx=-1;

/* ===================== boot ===================== */
$("startBtn").onclick=startGame;
$("retryBtn").onclick=startGame;
$("stageSub").textContent=CONFIG.stage+"  ·  "+CONFIG.conductor;
E.setBeatParams(BEAT_AMP, BEAT_BUF);   // Beat mode tuning
resize(); window.addEventListener("resize", resize);
loadBackdrop(); updateHud(performance.now());
requestAnimationFrame(loop);

function resize(){ field.width=1280; field.height=800; }
function loadBackdrop(){ back.onerror=()=>{ back.style.display="none"; }; back.src=CONFIG.assets.backdrop; }

async function startGame(){
  if(state!=="idle" && state!=="results") return;
  state="loading"; $("results").style.display="none"; $("startScreen").style.display="flex";
  $("startBtn").disabled=true; setStatus("Loading model…");
  try{ E.ensureAudio(); await E.resume(); await E.initTracking(); await E.startCamera(video); }
  catch(e){ setStatus("Camera/model error: "+e.message); $("startBtn").disabled=false; state="idle"; return; }
  // prefer a dropped MP3 (Recording mode); else fall back to the synth score
  hasMusic=await tryLoadMusic();
  console.log("[VC] music load:", hasMusic, "readyState", song.readyState, "src", song.currentSrc);
  if(hasMusic){ song.loop=true; song.volume=1; song.preservesPitch=true; song.webkitPreservesPitch=true; song.currentTime=0;
    try{ E.connectMedia(song); }catch(e){ console.warn("[VC] connectMedia failed:", e.message); hasMusic=false; } }
  if(!hasMusic){ await loadPiece(); loopBeats=Math.max(1, Math.round(piece.lenBeats)); }
  console.log("[VC] mode:", hasMusic?"RECORDING (music.mp3)":"SYNTH (fallback)");
  score=0; combo=0; ko=60; onTempoTotal=0; playTime=0; curRate=1; curVol=0.8; volTarget=0.8;
  scoreBeat=-1e-4; judge={text:"",cls:"",dev:0};
  onTempoRun=0; lastPraise=-9999; $("praise").style.animation="none"; $("praise").textContent="";
  E.resetBeats(); E.resetTrails(); E.resetMotion();
  setStatus(""); $("startScreen").style.display="none"; $("startBtn").disabled=false;
  state="countdown"; countdownEnd=performance.now()+3000;
}
async function loadPiece(){
  piece=BUILTIN;
  try{ const r=await fetch(CONFIG.assets.piece); if(r.ok){ piece=E.parseMidi(await r.arrayBuffer()); } }catch(e){}
}
function tryLoadMusic(){
  return new Promise(res=>{
    song.src=CONFIG.assets.music;
    song.onloadeddata=()=>res(true);
    song.onerror=()=>res(false);
    song.load();
    setTimeout(()=>res(song.readyState>=2), 3500);
  });
}

/* ===================== main loop ===================== */
function loop(){
  requestAnimationFrame(loop);
  const now=performance.now();
  const dt=lastFrameT? Math.min(0.1,(now-lastFrameT)/1000) : 0; lastFrameT=now;
  const results=E.detect(video, now);

  if(state==="countdown" && now>=countdownEnd){ state="playing"; playStart=now; lastScoreT=now; }

  if(state==="playing"){
    // Beat mode: your beat rate → tempo (yourBPM / refBPM); hand height → volume
    E.detectBeats(results, now);
    const bs=E.beatState();
    const med = bs.bpm ? 60000/bs.bpm : 600;
    const beatTimeout = Math.max(1500, 2.2*med);
    const moving = bs.n>=1 && bs.last && (now-bs.last)<beatTimeout;   // beats arriving = conducting
    const targetRate = bs.bpm ? E.clamp(bs.bpm/CONFIG.bpm, RATE_MIN, RATE_MAX) : curRate;
    curRate += ((moving?targetRate:STOP_RATE)-curRate)*RATE_EASE;
    const hh=E.handHeight(results); if(hh.present) volTarget=E.clamp(0.2+0.8*hh.height,0.2,1);  // hands up = louder
    curVol += ((moving?volTarget:0)-curVol)*VOL_EASE;
    E.setMasterVolume(curVol);
    if(hasMusic){
      song.playbackRate=E.clamp(curRate,0.25,3);
      if(moving && song.paused) song.play().catch(()=>{});
      else if(!moving && curVol<0.04 && !song.paused) song.pause();
    } else {
      advanceScore(now, moving);               // synth-score fallback
    }
    scoreTick(dt, moving);
    if(timeLeft(now)<=0) endGame();
  }

  E.updateTrails(results, now);
  drawField(now);
  updateHud(now);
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
  const on = moving && Math.abs(d)<MATCH_WIN;
  if(on){ onTempoTotal+=dt; combo++; score+=Math.round(dt*150*(1+Math.min(combo,400)/120));
    ko=E.clamp(ko+10*dt,0,100); judge={ text:"ON TEMPO!", cls:"perfect", dev:d };
    onTempoRun+=dt;                                 // sustained on-tempo → occasional praise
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
function drawField(now){
  const W=field.width,H=field.height; fctx.clearRect(0,0,W,H);
  drawGrid(W,H); drawHighway(W,H); E.drawTrails(fctx, field, now);
}
function drawGrid(W,H){
  const vpx=W/2, top=H*0.46, bot=H*0.96;
  fctx.strokeStyle="rgba(80,200,255,0.18)"; fctx.lineWidth=2;
  for(let i=-6;i<=6;i++){ const fx=vpx+i*(W*0.085);
    fctx.beginPath(); fctx.moveTo(vpx+(fx-vpx)*0.08, top); fctx.lineTo(fx, bot); fctx.stroke(); }
  for(let r=0;r<=8;r++){ const f=r/8, y=top+(bot-top)*(f*f), spread=W*0.5*(0.08+0.92*(f*f));
    fctx.beginPath(); fctx.moveTo(vpx-spread,y); fctx.lineTo(vpx+spread,y); fctx.stroke(); }
}
// push current audio level (RMS) into a scrolling history
function pushLevel(){
  const an=E.getAnalyser();
  let lvl=0;
  if(an){ const n=an.fftSize, b=new Uint8Array(n); an.getByteTimeDomainData(b);
    let s=0; for(let i=0;i<n;i++){ const d=(b[i]-128)/128; s+=d*d; } lvl=E.clamp(Math.sqrt(s/n)*3.2,0,1); }
  levelHist.push(lvl); while(levelHist.length>72) levelHist.shift();
}
function drawHighway(W,H){ pushLevel(); drawLiveHighway(W,H); }
// mirrored waveform highway flowing toward the conductor
function drawLiveHighway(W,H){
  const L=levelHist.length; if(L<2) return;
  const cx=W/2, top=H*0.42, bot=H*0.985;
  fctx.save(); fctx.globalCompositeOperation="lighter";
  const left=[], right=[];
  for(let i=0;i<L;i++){
    const f=i/(L-1), y=top+(bot-top)*Math.pow(f,1.5), hw=W*(0.012+0.46*f);
    const lvl=levelHist[L-1-i], off=hw*(0.06+0.94*lvl);
    left.push([cx-off,y]); right.push([cx+off,y]);
    fctx.strokeStyle=`rgba(255,150,30,${(0.12+0.6*lvl)*(0.25+0.75*f)})`; fctx.lineWidth=Math.max(1,2.4*f);
    fctx.beginPath(); fctx.moveTo(cx-off,y); fctx.lineTo(cx+off,y); fctx.stroke();
  }
  for(const pts of [left,right]){ fctx.strokeStyle="rgba(255,180,60,0.85)"; fctx.lineWidth=2.5; fctx.beginPath();
    pts.forEach((p,i)=> i?fctx.lineTo(p[0],p[1]):fctx.moveTo(p[0],p[1])); fctx.stroke(); }
  fctx.strokeStyle="rgba(255,224,140,0.9)"; fctx.lineWidth=3;
  fctx.beginPath(); fctx.moveTo(cx,top); fctx.lineTo(cx,bot); fctx.stroke();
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
  const ub=Math.round(E.getUserBPM());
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
function setStatus(t){ $("startStatus").textContent=t; }
